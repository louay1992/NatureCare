import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { LinearGradient } from "expo-linear-gradient";
import { CustomerReply } from "./CustomerReply";
import { CashCheck, OrderTool, ProductCheck } from "./OrderChecks";
import { Express } from "./Express";
import React, { useEffect, useState } from "react";
import { Animated, Easing, View, TextInput, Pressable, Linking, Share, useWindowDimensions } from "react-native";
import { useAnimatedValue } from "./animation";
import { Text, Button, Icon, Card, useTheme, useMotion, toneColors, StatusBadge, CopyButton, Accordion } from "./primitives";
import { HoldStrip } from "./StockHold";
import { WaitPanel } from "./WaitSupply";
import { waitByOrder } from "../domain/wait-supply";
import { CustomerChannelMark, DuplicateMark, duplicateNumbers, isCustomerChannel, isTrustedCustomer, TrustedMark } from "@naturecare/ui";
import { OfferLine } from "./OfferLine";
import { PackLine } from "./PackLine";
import { isFreeItem, orderOfferLine } from "../domain/offers";
import {
  date,
  money,
  openStatuses,
  statusActions,
  orderActionAllowed,
  statuses,
  amount,
  mapLink,
  whatsapp,
  cashDue,
  walletPaid,
  awaitingPayment,
  canChangePayment,
  doorLine,
  paymentLabels,
  prepaidPaid,
  orderShareText,
  statusNoteRequired,
  fulfillmentNote,
} from "../domain/model";
import { WalletPaidNote } from "./WalletNote";
import { PaymentPills } from "./PaymentSheets";
import type { Order, Status, Snapshot, OrderEvent } from "../domain/types";
import { canEditItems, canHandOff, isPrivate, isRestored } from "../domain/operations";
import { api } from "../services/api";
import { ListLoading } from "./Loading";
export function Confirm({
  message,
  confirm,
  cancel,
  label = "تأكيد",
  danger = false,
  pending = false,
  error = "",
}: {
  message: string;
  confirm: () => void;
  cancel: () => void;
  label?: string;
  danger?: boolean;
  pending?: boolean;
  error?: string;
}) {
  const { colors, s } = useTheme();
  return (
    <View style={{ gap: 18 }}>
      <View
        style={{
          alignSelf: "center",
          padding: 20,
          borderRadius: 40,
          backgroundColor: danger ? colors.dangerFill : colors.soft,
        }}
      >
        <Icon
          name={danger ? "xc" : "checkc"}
          color={danger ? colors.red : colors.primary}
          size={38}
        />
      </View>
      <Text style={{ fontSize: 18, textAlign: "center", lineHeight: 30 }}>
        {message}
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {error}
        </Text>
      )}
      <View style={s.row}>
        <Button
          label={label}
          color={danger ? colors.dangerAction : colors.action}
          onPress={confirm}
          disabled={pending}
          style={{ flex: 1 }}
        />
        <Button
          label="إلغاء"
          outline
          disabled={pending}
          onPress={cancel}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}
/** What each state means, under its name in «تغيير حالة الطلب» (owner's review, 8 December 2026). */
const statusHelp: Partial<Record<Status, { label: string; hint: string; icon: string }>> = {
  in_delivery: { label: "قيد التوصيل", hint: "أنت في الطريق إلى الزبون", icon: "motorcycle" },
  delivered: { label: "تم التسليم", hint: "سلّمت الطلب وحصّلت المطلوب", icon: "checkc" },
  no_answer: { label: "لم يتم الرد", hint: "اتصلت ولم يجب الزبون", icon: "phoneoff" },
  closed: { label: "الهاتف مغلق", hint: "هاتف الزبون مغلق أو خارج التغطية", icon: "phoneoff" },
  other: { label: "حالة أخرى", hint: "سبب آخر يؤخر الطلب، اكتبه في الملاحظة", icon: "info" },
  cancelled: { label: "إلغاء الطلب", hint: "لا يُسلَّم الطلب، والسبب مطلوب", icon: "xc" },
};
export function StatusForm({
  currency,onNote,
  order,
  onSave,
  busy,
  initial,
}: {
  order: Order;
  currency:string;
  onNote?:()=>void;
  onSave: (status: Status, note: string) => void;
  busy: boolean;
  /** Opened from a card's «إلغاء الطلب»: the status is chosen and the reason field waits. */
  initial?: Status;
}) {
  const { colors, s } = useTheme();
  const [chosen, setChosen] = useState<Status | null>(
      initial ?? (statusActions.includes(order.status) ? order.status : null),
    ),
    [note, setNote] = useState(initial==="cancelled"?"":order.captain_note || ""),
    [error, setError] = useState("");
  const {width,fontScale}=useWindowDimensions();
  const wide=width / fontScale >= 340;
  const allowed = statusActions.filter((k) => orderActionAllowed(order, k));
  const required = !!chosen && statusNoteRequired(chosen);
  const row = (k: Status) => {
    const help = statusHelp[k] || { label: statuses[k].label, hint: "", icon: statuses[k].icon };
    const on = k === chosen, danger = k === "cancelled";
    const ink = danger ? colors.red : toneColors(colors, statuses[k].tone === "info" ? "success" : statuses[k].tone).ink;
    return (
      <Pressable
        key={k}
        testID={"status-choice-" + k}
        accessibilityRole="radio"
        accessibilityLabel={help.label + "، " + help.hint}
        accessibilityState={{ checked: on }}
        onPress={() => {
          if(k!==chosen && (k==="cancelled"||chosen==="cancelled"))setNote("");
          setChosen(k);setError("");
        }} disabled={busy}
        style={({ pressed }) => [s.row, {
          gap: 6, minHeight: 52, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 14, flexGrow:1, flexBasis:danger?undefined:wide?"46%":"100%",
          borderWidth: on ? 2 : 1, borderColor: on ? (danger ? colors.red : colors.primary) : colors.border,
          backgroundColor: on ? (danger ? colors.dangerFill : colors.soft) : pressed ? colors.soft : colors.card,
        }]}
      >
        <View style={{ width: 26, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: danger ? colors.dangerFill : colors.soft }}>
          <Icon name={help.icon} size={18} color={ink} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: danger ? colors.red : colors.text }}>{help.label}</Text>
          {(!wide || danger) && !!help.hint && <Text style={{ fontSize: 12, lineHeight: 20, color: colors.muted }}>{help.hint}</Text>}
        </View>
        {/* The radio: a ring, filled when chosen. */}
        <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? (danger ? colors.red : colors.primary) : colors.field, alignItems: "center", justifyContent: "center" }}>
          {on && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: danger ? colors.red : colors.primary }} />}
        </View>
      </Pressable>
    );
  };
  const chosenLabel = chosen ? (statusHelp[chosen]?.label || statuses[chosen].label) : "";
  return (
    <View style={{ gap: 10 }} accessibilityRole="radiogroup">
      <View style={[s.row,{justifyContent:"space-between",gap:6}]}>
        <Text style={{flex:1,fontWeight:"700"}}>#{order.order_no} · {order.customer_name}</Text>
        <Text style={s.muted}>{statuses[order.status].label}</Text>
      </View>
      <View style={[s.row,{gap:6,justifyContent:"space-between",flexWrap:"wrap"}]}>
        <Text style={{fontWeight:"700"}}>{awaitingPayment(order)?"راجع الدفع":cashDue(order)>0?"للتحصيل "+money(cashDue(order),currency):"لا تحصيل نقدي"}</Text>
        {onNote&&<Button outline icon="note" label="ملاحظة فقط" disabled={busy} onPress={onNote}/>}
      </View>
      <View style={[s.row,{flexWrap:"wrap",gap:7}]}>{allowed.filter((k) => k !== "cancelled").map(row)}</View>
      {wide && chosen && chosen!=="cancelled" && <Text accessibilityLiveRegion="polite" style={s.muted}>{statusHelp[chosen]?.hint}</Text>}
      {/* The cancel stands apart, last, in the danger colour: it ends the order. */}
      {allowed.includes("cancelled") && (
        <View style={{ gap: 10, borderTopWidth: 1, borderColor: colors.border, paddingTop: 10 }}>{row("cancelled")}</View>
      )}
      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: required ? (chosen === "cancelled" ? colors.red : colors.text) : colors.muted }}>
          {chosen === "cancelled" ? "سبب الإلغاء (مطلوب)" : required ? "الملاحظة (مطلوبة)" : "ملاحظة (اختيارية)"}
        </Text>
        <TextInput
          accessibilityLabel={chosen === "cancelled" ? "سبب الإلغاء" : "ملاحظة الحالة"}
          value={note}
          onChangeText={(v) => { setNote(v); if (v.trim()) setError(""); }}
          multiline
          placeholderTextColor={colors.muted}
          autoFocus={initial === "cancelled"}
          placeholder={chosen === "cancelled" ? "لماذا لن يُسلَّم الطلب؟" : "مثلاً: طلب التوصيل بعد الخامسة"}
          style={[s.input, { height: required ? 82 : 60, textAlignVertical: "top" }, error ? { borderColor: colors.red, borderWidth: 2 } : null]}
        />
      </View>
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
      {!chosen && <Text style={[s.muted, { fontSize: 13, textAlign: "center" }]}>اختر حالة لحفظها</Text>}
      <Button
        label={busy ? "جارٍ الحفظ…" : chosen ? (chosen === "cancelled" ? "تأكيد إلغاء الطلب" : "احفظ: " + chosenLabel) : "احفظ الحالة"}
        color={chosen === "cancelled" ? colors.dangerAction : undefined}
        disabled={busy || !chosen}
        onPress={() => {
          if (chosen && statusNoteRequired(chosen) && !note.trim()) {
            setError(chosen === "cancelled" ? "اكتب سبب الإلغاء" : "اكتب الملاحظة");
            return;
          }
          if (chosen) onSave(chosen, note);
        }}
      />
    </View>
  );
}
export function PriceForm({
  order,
  mode,
  onSave,
  busy,
  currency,
}: {
  order: Order;
  mode: "request" | "direct";
  onSave: (payload: {
    total: string;
    reason: string;
    prices: { item_id: string; unit_price: number }[];
  }) => Promise<void>;
  busy: boolean;
  currency: string;
}) {
  const { colors, s } = useTheme();
  const [total, setTotal] = useState(String(order.total)),
    [reason, setReason] = useState(""),
    [prices, setPrices] = useState(
      Object.fromEntries(
        order.order_items.map((i) => [i.id, String(i.unit_price)]),
      ),
    ),
    [error, setError] = useState("");
  const direct = mode === "direct",
    sum = order.order_items.reduce(
      (n, i) => n + (amount(prices[i.id]) || 0) * i.qty,
      0,
    );
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ backgroundColor: colors.bg }}>
        <Text style={s.muted}>إجمالي الفاتورة الحالي (شامل التوصيل)</Text>
        <Text style={{ fontSize: 25, fontWeight: "700" }}>
          {money(order.total, currency)}
        </Text>
        <Text style={s.muted}>
          منتجات {money(order.items_total, currency)} + توصيل{" "}
          {money(order.delivery_fee, currency)}
        </Text>
      </Card>
      {direct ? (
        order.order_items.map((i) => isFreeItem(i) ? (
          // A free piece (phase 5) stays at zero: its price is not the captain's to change.
          <View key={i.id} style={{ gap: 4 }} testID={"price-free-" + i.id}>
            <Text style={{ flex: 1 }}>{i.products.name} × {i.qty}</Text>
            <Text style={s.muted}>هدية بقيمة {money(0, currency)} بعرض المنتج، لا يُعدَّل سعرها.</Text>
          </View>
        ) : (
          <View key={i.id} style={{ gap: 8 }}>
            <Text style={{ flex: 1 }}>
              {i.products.name} × {i.qty}
            </Text>
            <TextInput
              accessibilityLabel={"سعر " + i.products.name}
              value={prices[i.id]}
              keyboardType="decimal-pad"
              onChangeText={(v) => setPrices({ ...prices, [i.id]: v })}
              style={[s.input, { width: "100%", textAlign: "right" }]}
            />
          </View>
        ))
      ) : (
        <>
          <Text>الإجمالي المطلوب</Text>
          <TextInput
            testID="requested-total"
            accessibilityLabel="الإجمالي المطلوب"
            value={total}
            onChangeText={setTotal}
            keyboardType="decimal-pad"
            style={[s.input, { fontSize: 22, fontWeight: "700" }]}
          />
          <Text style={{ color: colors.primary }}>
            الفرق: {money((amount(total) || 0) - Number(order.total), currency)}
          </Text>
        </>
      )}
      {direct && <Text>إجمالي المنتجات: {money(sum, currency)}</Text>}
      <TextInput
        testID="price-reason"
        accessibilityLabel="سبب تعديل السعر"
        multiline
        placeholderTextColor={colors.muted}
        placeholder="سبب التعديل (مطلوب)"
        value={reason}
        onChangeText={setReason}
        style={[s.input, { height: 90, textAlignVertical: "top" }]}
      />
      {error && <Text style={{ color: colors.red }}>{error}</Text>}
      <Button
        label={direct ? "حفظ السعر" : "إرسال الطلب للإداري"}
        disabled={busy}
        onPress={() => {
          const changed = order.order_items
            .filter((i) => String(i.unit_price) !== prices[i.id])
            .map((i) => ({
              item_id: i.id,
              unit_price: amount(prices[i.id]) ?? NaN,
            }));
          if (!reason.trim()) {
            setError("اكتب سبب التعديل");
            return;
          }
          if (direct && !changed.length) {
            setError("لم تغيّر أي سعر");
            return;
          }
          void onSave({ total, reason, prices: changed }).catch((e) =>
            setError(e.message),
          );
        }}
      />
    </View>
  );
}
export function OrderDetails({
  customerReply,
  order: o,
  snapshot,
  onStatus,
  onPrice,
  onEdit,
  onHandoff,
  onWithdrawHandoff,
  onWithdrawEdit,
  readonly,
  onError,
  onHold,
  onPayment,
  onOpenOrder,
  onWaitAssign,
  onPickup,
}: {
  order: Order;
  snapshot: Snapshot;
  customerReply?:OrderReply;
  /** Opens another of his orders (the repeat of this one, when it is also his). */
  onOpenOrder?: (id: string) => void;
  /** Opens the stock-hold actions when this order waits for stock. */
  onHold?: () => void;
  /** «بانتظار التوفّر»: hands the order to the captain who has the product (existing handoff), and opens «قائمة الاستلام». */
  onWaitAssign?: (to: string) => void;
  onPickup?: () => void;
  /** Sham Cash (20261202150000): confirm a prepaid payment or change the method. */
  onPayment?: (kind: "confirm" | "method") => void;
  onStatus: () => void;
  onPrice: (mode: "request" | "direct") => void;
  onEdit?: () => void;
  onHandoff?: () => void;
  onWithdrawHandoff?: (id: string) => void;
  onWithdrawEdit?: (id: string) => void;
  readonly: boolean;
  onError: (s: string) => void;
}) {
  const { colors, s } = useTheme();
  const [events, setEvents] = useState<OrderEvent[] | null>(null),
    [historyLimit, setHistoryLimit] = useState(50),
    [show, setShow] = useState(false),
    [error, setError] = useState("");
  const [disputedOrder, setDisputedOrder] = useState<string | null>(null);
  const [changeOpen,setChangeOpen]=useState(false);
  const directReply=o.fulfillment_type!=="shipping" && openStatuses.includes(o.status) ? customerReply : undefined;
  const disputed = disputedOrder === o.id || directReply?.review || directReply?.approval==="dispute" || directReply?.approval==="unknown";
  const canCount = !disputed && !awaitingPayment(o) && cashDue(o)>0 && openStatuses.includes(o.status) && (!o.payment_method||o.payment_method==="cash");
  const note = fulfillmentNote(o);
  const currency = snapshot.settings.currency || "",
    pending = snapshot.prices.find(
      (p) => p.order_id === o.id && p.status === "pending",
    ),
    last = snapshot.prices.find((p) => p.order_id === o.id),
    status = statuses[o.status],
    handoff = snapshot.workbench?.outgoing.find((h) => h.order_id === o.id && h.status === "pending"),
    edit = snapshot.workbench?.edits.find((e) => e.order_id === o.id);
  const load = () => {
    setShow(true);
    if (readonly) {
      setError("سجل الطلب غير متاح دون اتصال");
      return;
    }
    setError("");
    setHistoryLimit(50);
    void api
      .history(o.id)
      .then((v) => setEvents(v.slice().reverse()))
      .catch((e) => setError(e.message));
  };
  const link = (url: string) =>
    void Linking.openURL(url).catch(() => onError("تعذر فتح الرابط"));
  const tone = isRestored(o) ? ("info" as const) : status.tone;
  const statusLabel = isRestored(o) ? "مسترجع من الإلغاء" : isPrivate(o) ? "طلب خاص" : status.label;
  return (
    <View style={{ gap: 8 }}>

      <View style={{ gap: 8 }}>
        <View style={[s.row, { justifyContent: "space-between", flexWrap:"wrap", gap:6 }]}>
          <View style={{maxWidth:"100%"}}>
            <StatusBadge label={statusLabel} tone={tone} icon={isRestored(o) ? "undo" : status.icon} />
          </View>
          <Text style={[s.muted,{maxWidth:"100%"}]}>#{o.order_no} · {date(o.created_at)}</Text>
        </View>
        {directReply?<LinearGradient colors={[colors.navy,colors.dark?colors.action:colors.primary]} start={{x:0,y:0}} end={{x:1,y:1}} style={{paddingHorizontal:15,paddingVertical:11,borderRadius:17,gap:8}}>
          <View style={[s.row,{justifyContent:"space-between",flexWrap:"wrap"}]}>
            <View style={{flexShrink:1}}>
              <Text style={{color:"#fff",fontSize:13.6}}>{disputed?"التحصيل موقوف":awaitingPayment(o)?"بانتظار الدفع":cashDue(o)>0?"المطلوب من الزبون":"لا تحصيل"}</Text>
              {!disputed && !awaitingPayment(o)&&<Text adjustsFontSizeToFit minimumFontScale={.72} numberOfLines={1} style={{color:"#fff",fontSize:25.6,fontWeight:"700"}}>{money(cashDue(o),currency)}</Text>}
            </View>
            {canCount&&<Pressable accessibilityRole="button" accessibilityLabel="احسب الباقي" accessibilityState={{expanded:changeOpen}} onPress={()=>setChangeOpen(!changeOpen)}
              style={[s.row,{minHeight:48,gap:6,paddingHorizontal:12,borderRadius:12,borderWidth:1,borderColor:"#ffffff55",backgroundColor:"#ffffff18"}]}>
              <Icon name="cash" color="#fff" size={18}/><Text style={{color:"#fff",fontSize:14.5,fontWeight:"700"}}>الباقي</Text>
            </Pressable>}
          </View>
          <View style={[s.row,{borderTopWidth:1,borderTopColor:"#ffffff40",paddingTop:6,justifyContent:"space-between",flexWrap:"wrap"}]}>
            <View style={[s.row,{gap:5}]}><Icon name="wallet" color={colors.accent} size={15}/><Text style={{color:"#fff",fontSize:12.4}}>{paymentLabels[o.payment_method||"cash"]}</Text></View>
            <View style={[s.row,{gap:5}]}><Icon name="truck" color={colors.accent} size={15}/><Text style={{color:"#fff",fontSize:12.4}}>{o.delivery_mode==="door"?"لباب المنزل":"عادي"}</Text></View>
            <View style={[s.row,{gap:5}]}><Icon name="box" color={colors.accent} size={15}/><Text style={{color:"#fff",fontSize:12.4}}>{o.order_items.reduce((n,i)=>n+Number(i.qty),0)} قطعة</Text></View>
          </View>
        </LinearGradient>:<View style={[s.row,{flexWrap:"wrap",gap:8,justifyContent:"space-between"}]}>
          <View style={[s.row,{gap:4,flexShrink:1}]}><Text style={{ fontWeight: "700", fontSize: 18,flexShrink:1 }}>{o.customer_name}</Text><TrustedMark variant="icon" trusted={isTrustedCustomer(o)} testID="order-trusted" /></View>
          <View><Text style={s.muted}>{disputed?"التحصيل موقوف":awaitingPayment(o)?"بانتظار الدفع":cashDue(o)>0?"للتحصيل":"لا تحصيل"}</Text>
            {!disputed && !awaitingPayment(o) && <Text style={{fontWeight:"700",fontSize:19}}>{money(cashDue(o),currency)}</Text>}</View>
        </View>}
      </View>
      {directReply&&<CustomerReply order={o.id} detail disabled={readonly} reply={directReply}
        info={{number:o.order_no,total:o.total,paid:o.payment_status==="paid",area:snapshot.operations?.areas?.find(a=>a.id===o.area_id)?.name,order:o,currency}}/>}
      {directReply&&canCount&&changeOpen&&<CashCheck key={o.id} order={o} currency={currency} inline/>}
      <Express mode="detail" orders={snapshot.orders} omitReply={!!directReply} orderId={o.id} onHoldChange={setDisputedOrder} disabled={readonly} refresh={()=>onOpenOrder?.(o.id)}/>
      <DuplicateMark
        variant="notice"
        orders={duplicateNumbers(o)}
        testID="order-duplicates"
        canOpen={(n) => snapshot.orders.some((x) => x.order_no === n)}
        onOpen={onOpenOrder ? (n) => { const other = snapshot.orders.find((x) => x.order_no === n); if (other) onOpenOrder(other.id); } : undefined}
      />

      <CustomerChannelMark variant="notice" customer={isCustomerChannel(o)} testID="order-channel" />

      {(() => {
        const hold = snapshot.holds?.find((h) => h.order_id === o.id);
        const wait = openStatuses.includes(o.status) ? waitByOrder(snapshot.waitSupply).get(o.id) : undefined;
        if (wait?.length) return (
          <Card style={{ gap: 10 }}>
            <WaitPanel inline orderNo={o.order_no} lines={wait} readonly={readonly} onAssign={onWaitAssign ? (c) => onWaitAssign(c.id) : undefined}
              onPickup={onPickup} onCheck={hold && onHold ? onHold : undefined} />
          </Card>
        );
        return hold && onHold ? <HoldStrip hold={hold} onPress={onHold} /> : null;
      })()}
      <Card style={{ gap: 10 }}>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          {directReply&&<View style={[s.row,{gap:4,flex:1}]}><Text numberOfLines={2} style={{fontWeight:"700",fontSize:16,flexShrink:1}}>{o.customer_name}</Text><TrustedMark variant="icon" trusted={isTrustedCustomer(o)} testID="order-trusted"/></View>}
          <Pressable accessibilityRole="button" accessibilityLabel={"اتصال " + o.customer_phone} onPress={() => link("tel:" + o.customer_phone)} style={{ minHeight: 44, justifyContent: "center", flex: 1 }}>
            <Text style={{ fontSize: directReply?15:20, fontWeight: "700", color: colors.green, fontVariant: ["tabular-nums"] }}>{o.customer_phone}</Text>
          </Pressable>
          <CopyButton value={o.customer_phone} label="الرقم" />
        </View>
        {!!o.customer_address && (
          <View style={[s.row, { alignItems: "flex-start" }]}>
            <Icon name="pin" size={16} color={colors.muted} />
            <Text style={{ flex: 1 }}>{o.customer_address}</Text>
            <CopyButton value={o.customer_address} label="العنوان" />
          </View>
        )}
        <View style={s.row}>
          <Button
            style={{ flex: 1 }}
            label="واتساب"
            disabled={disputed}
            color={colors.action}
            icon="wa"
            onPress={() =>
              link(
                whatsapp(
                  o,
                  snapshot.captain.name,
                  snapshot.settings.business_name || "",
                  currency,
                  snapshot.settings.phone_country || "",
                ),
              )
            }
          />
          {mapLink(o) && <Button style={{ flex: 1 }} label="الخريطة" outline icon="pin" onPress={() => link(mapLink(o)!)} />}
        </View>
      </Card>
      <ProductCheck key={JSON.stringify([o.id,o.order_items.map(i=>[i.id,i.product_id,i.qty])])} order={o} stock={snapshot.stock}>
        {openStatuses.includes(o.status) && <OrderTool primary label="تغيير الحالة / ملاحظة" title="تغيير الحالة" icon="flag" disabled={readonly} onPress={onStatus}/>}
        <OrderTool label={show?"طي سجل الطلب":"سجل الطلب"} title={show?"طي السجل":"السجل"} icon="note" expanded={show}
          onPress={()=>show?setShow(false):load()}/>
      </ProductCheck>
      {show && (
        <View style={{ gap: 8 }}>
          <Button label="تحديث السجل" icon="refresh" outline onPress={load}/>
          {error ? (
            <Text style={{ color: colors.red }}>{error}</Text>
          ) : events === null ? (
            <ListLoading label="جارٍ تحميل السجل" count={2} lines={1} amount={false} />
          ) : events.length ? (
            events.slice(0, historyLimit).map((e, i) => (
              <View
                key={e.id || i}
                style={{
                  borderRightWidth: 2,
                  borderColor: statuses[e.status] ? toneColors(colors, statuses[e.status].tone).ink : colors.primary,
                  paddingRight: 10,
                }}
              >
                <Text style={{ fontWeight: "700" }}>
                  {statuses[e.status]?.label || e.status} · {date(e.created_at)}
                </Text>
                {e.note && <Text style={s.muted}>{e.note}</Text>}
              </View>
            ))
          ) : (
            <Text>لا أحداث مسجلة لهذا الطلب</Text>
          )}
          {events && events.length > historyLimit && (
            <Button
              label="أحداث أقدم"
              outline
              onPress={() => setHistoryLimit(historyLimit + 50)}
            />
          )}
        </View>
      )}
      <Accordion title={"المنتجات (" + o.order_items.reduce((n, i) => n + Number(i.qty), 0) + " قطعة)"} initiallyOpen testID="order-products">
        {o.order_items.map((i) => (
          <View key={i.id} style={{ borderBottomWidth: 1, borderColor: colors.border }}>
            <View style={[s.row, { paddingVertical: 8 }]}>
              <Text style={{ fontWeight: "700", color: colors.primary }}>×{i.qty}</Text>
              <Text style={{ flex: 1 }}>{i.products.name}</Text>
              <Text style={{ fontVariant: ["tabular-nums"], color: isFreeItem(i) ? colors.primary : undefined }}>{money(i.unit_price, currency)}</Text>
            </View>
            <PackLine item={i} />
            <OfferLine item={i} currency={currency} order={o} />
          </View>
        ))}
        <Text style={s.muted}>
          منتجات {money(o.items_total, currency)} + توصيل {money(o.delivery_fee, currency)}
          {Number(o.door_fee) > 0 ? ` (منها لباب المنزل ${money(o.door_fee, currency)})` : ""}
        </Text>
        {!!orderOfferLine(o, currency) && <Text style={{ color: colors.green, fontWeight: "700" }} testID="order-offer-line">{orderOfferLine(o, currency)}</Text>}
        {disputed ? <Text style={{ color: colors.red }}>التحصيل موقوف للمراجعة</Text> : <Text testID="order-cash-due" style={{ fontSize: 25, lineHeight: 40, fontWeight: "700", fontVariant: ["tabular-nums"] }}>المطلوب {money(cashDue(o), currency)}</Text>}
        {!directReply&&canCount&&<CashCheck key={o.id} order={o} currency={currency}/>}
        <WalletPaidNote order={o} currency={currency} testID="order-wallet-note" />
      </Accordion>
      {!!o.payment_method && (o.payment_method !== "cash" || o.delivery_mode === "door" || canChangePayment(o)) && (
        <Card style={{ gap: 8 }}>
          <View style={[s.row, { justifyContent: "space-between", gap: 8 }]}>
            <Text style={{ fontWeight: "700" }}>التوصيل والدفع</Text>
            <Text style={s.muted}>{paymentLabels[o.payment_method]}</Text>
          </View>
          <PaymentPills order={o} testID="detail-pay" />
          {o.delivery_mode === "door" && !!doorLine(o.door_address) && <Text style={s.muted}>باب المنزل: {doorLine(o.door_address)}</Text>}
          {prepaidPaid(o) && <Text style={s.muted}>دفع الزبون مسبقاً{o.paid_at ? " · " + date(o.paid_at) : ""}؛ لا تحصيل عند الباب، ويبقى ثمن المنتجات على عهدتك للإدارة.</Text>}
          {onPayment && !readonly && !disputed && awaitingPayment(o) && <Button label="تأكيد الدفع" icon="checkc" onPress={() => onPayment("confirm")} />}
          {onPayment && !readonly && !disputed && canChangePayment(o) && <Button outline label="تغيير طريقة الدفع" icon="wallet" onPress={() => onPayment("method")} />}
        </Card>
      )}
      {note && (
        <View
          style={[
            s.notice,
            { backgroundColor: colors.soft, borderColor: colors.border },
          ]}
        >
          <Text style={{ fontWeight: "700" }}>من الإداري</Text>
          <Text>{note}</Text>
          <Text style={s.muted}>
            {date(
              snapshot.notifications.find(
                (n) => n.order_id === o.id && n.kind === "admin_note",
              )?.created_at ||
                events?.find((e) => e.note?.startsWith("ملاحظة من الإداري"))
                  ?.created_at ||
                o.created_at,
            )}
          </Text>
        </View>
      )}
      {o.captain_note && (
        <View style={s.notice}>
          <Text style={{ fontWeight: "700" }}>
            ملاحظتك · {date(o.captain_note_at || o.status_at)}
          </Text>
          <Text>{o.captain_note}</Text>
        </View>
      )}
      {last && (
        <View style={s.notice}>
          <Text style={{ fontWeight: "700" }}>
            {last.status === "pending"
              ? "بانتظار موافقة الإداري على تعديل الإجمالي"
              : last.status === "approved"
                ? "وافق الإداري على تعديل الإجمالي"
                : "رفض الإداري تعديل الإجمالي"}
          </Text>
          <Text>
            {money(last.old_total, currency)} ←{" "}
            {money(last.new_total, currency)}
          </Text>
          <Text>{last.reason}</Text>
          {last.admin_note && <Text>{last.admin_note}</Text>}
        </View>
      )}
      {handoff && (
        <View style={s.notice} testID="handoff-pending">
          <Text style={{ fontWeight: "700" }}>بانتظار قبول {handoff.to} للإسناد</Text>
          <Text style={s.muted}>يبقى الطلب معك حتى يقبله. {handoff.note || ""}</Text>
          {onWithdrawHandoff && (
            <Button label="سحب الإسناد" outline icon="undo" disabled={readonly} onPress={() => onWithdrawHandoff(handoff.id)} />
          )}
        </View>
      )}
      {edit && (
        <View style={s.notice} testID="edit-pending">
          <Text style={{ fontWeight: "700" }}>بانتظار تسعير المسوّقة</Text>
          <Text>{edit.items.map((i) => i.name + " ×" + i.qty).join("، ")}</Text>
          <Text style={s.muted}>يبقى الإجمالي الحالي مرجع التسليم حتى قرارها.</Text>
          {onWithdrawEdit && (
            <Button label="سحب طلب التسعير" outline icon="undo" disabled={readonly} onPress={() => onWithdrawEdit(edit.id)} />
          )}
        </View>
      )}
      <OrderStepper order={o} />
      <Text style={s.muted}>آخر تغيير للحالة {date(o.status_at)}</Text>
      {openStatuses.includes(o.status) && (
        <>
          {onEdit && canEditItems(o) && (
            <Button label="تعديل المنتجات" icon="edit" outline disabled={readonly} onPress={onEdit} testID="edit-items" />
          )}
          {onHandoff && canHandOff(o) && !handoff && (
            <Button label="إسناد لكابتن آخر" icon="swap" outline disabled={readonly} onPress={onHandoff} testID="handoff" />
          )}
          {o.order_source === "marketer_app" && (
            <Text style={s.muted}>
              أسعار منتجات المسوّقة مثبتة. المنتج المضاف يُسعَّر بربحها المحفوظ أو ينتظر موافقتها.
            </Text>
          )}
          {walletPaid(o) && (
            <Text style={s.muted}>
              منتجات الطلب ومبالغه مدفوعة من الرصيد ومحفوظة؛ لا تُعدَّل أسعاره أو منتجاته. للتصحيح تلغيه الإدارة.
            </Text>
          )}
          {!pending && o.order_source !== "marketer_app" && !walletPaid(o) && (
            <Button
              label="طلب تعديل الإجمالي"
              icon="tag"
              outline
              disabled={readonly}
              onPress={() => onPrice("request")}
            />
          )}{" "}
          {snapshot.settings.captain_can_edit_price === "true" &&
            o.order_source !== "marketer_app" && !walletPaid(o) && (
              <Button
                label="تعديل السعر مباشرة"
                outline
                icon="cash"
                disabled={readonly}
                onPress={() => onPrice("direct")}
              />
            )}
        </>
      )}
      {o.delivered_at && (
        <Text style={{ color: colors.green }}>
          سُلّم {date(o.delivered_at)}
        </Text>
      )}
      <Button
        label="مشاركة ملخص الطلب"
        outline
        icon="msg"
        onPress={() =>
          void Share.share({
            message: orderShareText(o, currency),
          })
        }
      />
    </View>
  );
}

/** Progress of one order (Motion UI laws: connectedness): picked up, in delivery, delivered, joined by a line that
 *  fills (400 ms) when the order moves on. Follow-up states sit on the middle step in the warning tone. */
export function OrderStepper({ order }: { order: Order }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const steps = ["استُلم", "قيد التوصيل", "مُسلَّم"];
  const closed = order.status === "cancelled" || order.status === "returned";
  const at = order.status === "delivered" ? 2 : ["in_delivery", "no_answer", "closed", "other"].includes(order.status) ? 1 : 0;
  const warn = ["no_answer", "closed", "other"].includes(order.status);
  const fill = useAnimatedValue(motion ? 0 : at / 2);
  useEffect(() => {
    if (motion) Animated.timing(fill, { toValue: at / 2, duration: 400, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    else fill.setValue(at / 2);
  }, [at, motion, fill]);
  if (closed)
    return (
      <View style={[s.notice, { backgroundColor: colors.dangerFill }]}>
        <Text style={{ fontWeight: "700", color: colors.red }}>{order.status === "cancelled" ? "الطلب ملغى" : "الطلب مرتجع"}</Text>
      </View>
    );
  const ink = warn ? colors.warning : colors.green;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={"مرحلة الطلب: " + steps[at] + (warn ? "، يحتاج متابعة" : "")} style={{ paddingHorizontal: 8, gap: 6 }}>
      <View style={{ height: 28, justifyContent: "center" }}>
        <View style={{ position: "absolute", right: 14, left: 14, height: 4, borderRadius: 2, backgroundColor: colors.border }} />
        <Animated.View style={{ position: "absolute", right: 14, height: 4, borderRadius: 2, backgroundColor: ink, width: fill.interpolate({ inputRange: [0, 1], outputRange: ["0%", "92%"] }) }} />
        <View style={{ flexDirection: "row-reverse", justifyContent: "space-between" }}>
          {steps.map((label, i) => (
            <View key={label} style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: i <= at ? ink : colors.card, borderWidth: 2, borderColor: i <= at ? ink : colors.border }}>
              {i < at || order.status === "delivered" ? <Icon name="check" size={14} color="#fff" /> : <Text style={{ fontSize: 12, lineHeight: 20, color: i <= at ? "#fff" : colors.muted, fontWeight: "700" }}>{i + 1}</Text>}
            </View>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: "row-reverse", justifyContent: "space-between" }}>
        {steps.map((label, i) => (
          <Text key={label} style={{ fontSize: 12, lineHeight: 20, color: i === at ? colors.text : colors.muted, fontWeight: i === at ? "700" : "400" }}>
            {label}
          </Text>
        ))}
      </View>
    </View>
  );
}
