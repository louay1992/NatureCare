import { OrderCue, SavingCue } from "./OrderFeedback";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { LinearGradient } from "expo-linear-gradient";
import { CustomerReply } from "./CustomerReply";
import { defaultTemplates, fill, messageFor } from "../domain/whatsapp";
import { addressClosedAttempt, customerReadsNote, followupsByOrder } from "../domain/operations34";
import { Band, Tool } from "./FieldKit";
import { replyClock, replyStamp } from "../domain/customerReply";
import { orderPhoto } from "../domain/field-stop";
import { CashCheck, OrderTool, ProductCheck } from "./OrderChecks";
import { Express, type RapidOrders } from "./Express";
import React, { useEffect, useState } from "react";
import { Image, Modal, Animated, Easing, View, TextInput, Pressable, Linking, Share, useWindowDimensions } from "react-native";
import { useAnimatedValue } from "./animation";
import { countAr } from "../domain/arabic";
import { Sheet, Motion, Text, Button, Icon, Card, useTheme, useMotion, toneColors, StatusBadge, CopyButton, Accordion } from "./primitives";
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
  statusLook,
  amount,
  mapLink,
  whatsapp, phone,
  cashDue,
  walletPaid,
  awaitingPayment,
  adminPayment,
  adminPaymentNote,
  canOpenPayment,
  paymentAction,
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
        {pending ? <SavingCue color={danger ? colors.red : colors.primary}/> :
          <Icon name={danger ? "info" : "flag"} color={danger ? colors.red : colors.primary} size={38}/>}
      </View>
      <Text style={{ fontSize: 18, textAlign: "center", lineHeight: 30 }}>
        {message}
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {error}
        </Text>
      )}
      <View style={[s.row,{gap:8,flexWrap:"wrap"}]}>
        <Button
          label={pending?"جارٍ الحفظ…":label}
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
/** An attempt at a closed address, beside «الهاتف مغلق» (phase 4.2b): saved as no_answer with its own result. */
const addressHelp = { label: "العنوان مغلق", hint: "وصلت ولم أجد أحداً يستلم الطلب", icon: "door" };
export type AttemptExtra = { result: "address_closed"; publicNote?: string };
const letters = { one: "حرف واحد", two: "حرفان", few: "أحرف", many: "حرفاً" };
/** The note the customer reads on her order (captain_set_public_note): apart from the private note, at most 200
 *  characters, with what is left counted as she types. Empty clears it. */
export function PublicNoteField({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const { colors, s } = useTheme();
  const left = 200 - value.length;
  return <View style={{ gap: 6 }}>
    <View style={[s.row, { justifyContent: "space-between", gap: 8 }]}>
      <View style={[s.row, { gap: 6, flexShrink: 1 }]}><Icon name="eye" size={16} color={colors.primary} />
        <Text style={{ fontWeight: "700", fontSize: 15, flexShrink: 1 }}>ملاحظة يراها الزبون</Text></View>
      {/* Heard only near the limit and past it, never on every letter. */}
      <Text accessibilityLiveRegion={left <= 20 ? "polite" : "none"} style={{ fontSize: 12.5, color: left < 0 ? colors.red : colors.muted }}>
        {left < 0 ? `زاد ${countAr(-left, letters)} على الحد` : left === 0 ? "بلغت الحد" : `بقي ${countAr(left, letters)}`}</Text>
    </View>
    <TextInput accessibilityLabel="ملاحظة يراها الزبون على طلبه" testID="public-note" value={value} editable={!disabled} multiline
      onChangeText={onChange} placeholder="مثلاً: وصلت ولم أجد أحداً، أعود بعد العصر" placeholderTextColor={colors.muted}
      style={[s.input, { minHeight: 64, maxHeight: 160, textAlignVertical: "top", backgroundColor: colors.bg, borderRadius: 12 }, left < 0 ? { borderColor: colors.red, borderWidth: 2 } : null]} />
    <Text style={{ fontSize: 12.5, lineHeight: 20, color: colors.muted }}>تظهر للزبون في صفحة طلبه. ملاحظتك الخاصة أدناه لا يراها.</Text>
  </View>;
}
/** On an order from the customer's own app: the note she reads on it, and a way to write or change it. Saving says so
 *  in place; a refusal is said under the field, which keeps what he typed. */
function PublicNoteCard({ order, onSave }: { order: Order; onSave?: (note: string) => Promise<void> }) {
  const { colors, s } = useTheme();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(order.public_note || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    if (!onSave || busy) return;
    if (text.trim().length > 200) { setError("ملاحظة الزبون 200 حرف على الأكثر"); return; }
    setBusy(true); setError("");
    try { await onSave(text); setOpen(false); }
    catch (e) { setError((e as Error)?.message || "تعذّر حفظ الملاحظة"); }
    finally { setBusy(false); }
  };
  // Plain information, not a warning: the card's own surface, not the notice tint.
  return <View style={{ gap: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }} testID="public-note-card">
    {open ? <>
      <PublicNoteField value={text} onChange={(v) => { setText(v); setError(""); }} disabled={busy} />
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text>}
      <View style={[s.row, { gap: 8 }]}>
        <Button label={busy ? "جارٍ الحفظ…" : text.trim() ? "احفظ الملاحظة" : "امسح الملاحظة"} onPress={() => void save()} disabled={busy} style={{ flex: 1 }} />
        <Button label="إلغاء" outline disabled={busy} onPress={() => { setOpen(false); setText(order.public_note || ""); setError(""); }} style={{ flex: 1 }} />
      </View>
    </> : <>
      <View style={[s.row, { justifyContent: "space-between", gap: 8 }]}>
        <View style={[s.row, { gap: 6, flexShrink: 1 }]}><Icon name="eye" size={16} color={colors.primary} />
          <Text style={{ fontWeight: "700", flexShrink: 1 }}>ملاحظة يراها الزبون</Text></View>
        {!!onSave && <Pressable accessibilityRole="button" testID="public-note-edit" onPress={() => setOpen(true)}
          accessibilityLabel={order.public_note ? "تعديل الملاحظة التي يراها الزبون" : "كتابة ملاحظة يراها الزبون"}
          style={{ minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 8 }}>
          <Text style={{ fontWeight: "700", color: colors.primary }}>{order.public_note ? "تعديل" : "كتابة"}</Text>
        </Pressable>}
      </View>
      <Text style={{ color: order.public_note ? colors.text : colors.muted }}>{order.public_note || "لم تكتب له ملاحظة. يراها في صفحة طلبه إن كتبتها."}</Text>
    </>}
  </View>;
}
/** What each state means, under its name in «تغيير حالة الطلب» (owner's review, 8 December 2026). */
const statusHelp: Partial<Record<Status, { label: string; hint: string; icon: string }>> = {
  in_delivery: { label: "قيد التوصيل", hint: "أنت في الطريق إلى الزبون", icon: "motorcycle" },
  delivered: { label: "تم التسليم", hint: "سلّمت الطلب وحصّلت المطلوب", icon: "checkc" },
  no_answer: { label: "لم يتم الرد", hint: "اتصلت ولم يجب الزبون", icon: "phoneoff" },
  closed: { label: "الهاتف مغلق", hint: "هاتف الزبون مغلق أو خارج التغطية", icon: "lock" },
  other: { label: "حالة أخرى", hint: "سبب آخر يؤخر الطلب، اكتبه في الملاحظة", icon: "flag" },
  cancelled: { label: "إلغاء الطلب", hint: "لا يُسلَّم الطلب، والسبب مطلوب", icon: "xc" },
};
type OrderFrame = {
  onClose:()=>void;
  closeRef:React.MutableRefObject<(()=>void)|null>;
  onNote?:()=>void;
  onOpenOrder?:(id:string)=>void;
  customerReply?:OrderReply;
  snapshot:Snapshot;
};
function useOrderTools(order:Order,{snapshot,onOpenOrder}:OrderFrame,onMore:()=>void,blocked=false){
  const {s,colors}=useTheme();
  const [switching,setSwitching]=useState(false);
  const tools=<View style={[s.row,{gap:2}]}>
    <Pressable accessibilityLabel="اختيار طلب" accessibilityRole="button" disabled={blocked}
      accessibilityState={{expanded:switching,disabled:blocked}} onPress={()=>setSwitching(!switching)}
      style={[s.row,{backgroundColor:colors.soft,paddingHorizontal:9,borderRadius:12,minHeight:44}]}>
      <Text style={{fontWeight:"700",color:colors.primary}}>#{order.order_no}</Text><View style={{transform:[{rotate:switching?"180deg":"0deg"}]}}><Icon name="chev" size={14}/></View>
    </Pressable>
    <Tool icon="more" label="المزيد عن الطلب" onPress={()=>{setSwitching(false);onMore()}} disabled={blocked}/>
  </View>;
  const picker=switching&&<Card>{snapshot.orders.filter(o=>o.id===order.id||openStatuses.includes(o.status)).map(o=>
    <Pressable accessibilityRole="button" key={o.id} onPress={()=>{setSwitching(false);if(o.id!==order.id)onOpenOrder?.(o.id)}}
      style={[s.row,{minHeight:48,gap:8,backgroundColor:o.id===order.id?colors.soft:"transparent",paddingHorizontal:8,borderRadius:10}]}>
      <Text>#{o.order_no}</Text><Text style={{flex:1,fontWeight:"700"}}>{o.customer_name}</Text><Text style={s.muted}>{statusLook(o).label}</Text>
    </Pressable>)}</Card>;
  return {tools,picker};
}
export function StatusForm({
  onClose,closeRef,snapshot,customerReply,onOpenOrder,
  currency,onNote,
  order,
  onSave,
  busy,
  initial,
}: {
  order: Order;
  currency:string;
  onSave: (status: Status, note: string, reminder?: 15 | 30 | 60, attempt?: AttemptExtra) => void;
  busy: boolean;
  /** Opened from a card's «إلغاء الطلب»: the status is chosen and the reason field waits. */
  initial?: Status;
} & OrderFrame) {
  const { colors, s } = useTheme();
  const listRef=React.useRef<React.ComponentRef<typeof import("react-native").ScrollView>>(null);
  const motion=useMotion();
  const [chosen, setChosen] = useState<Status | null>(
      initial ?? null,
    ),
    [note, setNote] = useState(order.captain_note || ""),
    [reason, setReason] = useState(""),
    [minutes, setMinutes] = useState<0 | 15 | 30 | 60>(0),
    [editing, setEditing] = useState(false),
    [error, setError] = useState(""),
    // «العنوان مغلق» is an attempt with the status no_answer and its own result (captain_record_attempt); the note she
    // reads on her order may be written with it.
    [addressClosed, setAddressClosed] = useState(order.status === "no_answer" && order.attempt_result === "address_closed"),
    [publicNote, setPublicNote] = useState(order.public_note || "");
  // The server counts the delay from save, not from opening the sheet.
  const [previewTime, setPreviewTime] = useState(Date.now);
  useEffect(() => {
    if (!minutes) return;
    const clock = setInterval(() => setPreviewTime(Date.now()), 30000);
    return () => clearInterval(clock);
  }, [minutes]);
  const readsNote = customerReadsNote(order);
  const {width,fontScale}=useWindowDimensions();
  const wide=width / fontScale >= 312;
  const dense = wide && width < 355;
  const blocked=!!customerReply&&(customerReply.review||customerReply.approval==="unknown"||customerReply.approval==="dispute");
  const allowed = statusActions.filter((k) => orderActionAllowed(order, k)&&!(blocked&&(k==="delivered"||k==="in_delivery")));
  const area=snapshot.operations?.areas?.find(a=>a.id===order.area_id)?.name;
  const cancelling = chosen === "cancelled";
  const contact = chosen && messageFor(chosen);
  const existing = React.useMemo(() => followupsByOrder(snapshot.operations?.followups).get(order.id)?.call,
    [order.id,snapshot.operations?.followups]);
  const settings = snapshot.operations?.settings;
  const reminderAllowed = !!snapshot.operations && !!contact && order.fulfillment_type !== "shipping";
  const message = contact && fill((contact === "no_answer" ? settings?.wa_no_answer : settings?.wa_phone_off) ||
    defaultTemplates[contact], { customer: order.customer_name, captain: snapshot.captain.name, orderNo: order.order_no });
  const [fullMessage, expand] = useState(false);
  const [history,setHistory]=useState<OrderEvent[]>();
  const [historyError,setHistoryError]=useState("");
  const [loading,setLoading]=useState(false);
  const [more,setMore]=useState(false);
  const {tools,picker}=useOrderTools(order,{snapshot,onOpenOrder,onClose,closeRef},()=>setMore(!more),busy||!!reason||minutes>0||publicNote!==(order.public_note||"")||note!==(order.captain_note||""));
  const toggleHistory=()=>{
    if(history){setHistory(undefined);return}
    setHistoryError("");setLoading(true);
    void api.history(order.id).then(rows=>setHistory(rows.slice().reverse())).catch(e=>setHistoryError(e.message)).finally(()=>setLoading(false));
  };
  const required = !!chosen && statusNoteRequired(chosen);
  const row = (k: Status, address = false) => {
    const help = address ? addressHelp : statusHelp[k] || { label: statuses[k].label, hint: "", icon: statuses[k].icon };
    const on = k === chosen && (k !== "no_answer" || address === addressClosed), danger = k === "cancelled";
    const ink = danger ? colors.red : k===next ? colors.green : colors.primary;
    return (
      <Pressable
        key={address ? "address_closed" : k}
        testID={"status-choice-" + (address ? "address_closed" : k)}
        accessibilityRole="radio"
        accessibilityLabel={help.label + "، " + help.hint}
        aria-checked={on} accessibilityState={{checked:on,disabled:busy}}
        onPress={() => {
          if(!on){setMinutes(0);expand(false)}
          setChosen(k);setAddressClosed(address);setError("");listRef.current?.scrollTo({y:0,animated:motion});
        }} disabled={busy}
        style={({ pressed }) => [s.row, {
          gap: dense?5:7, minHeight: dense?50:58, paddingHorizontal: dense?7:10, paddingVertical: 6, borderRadius: 14, flexGrow:1, flexBasis:danger?undefined:wide?"46%":"100%",
          borderWidth: 1.5, borderColor: on ? (danger ? colors.red : colors.primary) : colors.border,
          backgroundColor: on ? (danger ? colors.dangerFill : colors.soft) : pressed ? colors.soft : colors.card,
        }]}
      >
        <View style={{ width: dense?26:34, height: dense?26:34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: on ? colors.action : danger ? colors.dangerFill : k===next?colors.successFill:colors.soft }}>
          <OrderCue active={on}><Icon name={help.icon} size={18} color={on?"#fff":ink} /></OrderCue>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: dense?13.5:k===next?17:15, fontWeight: "700", color: on?ink:colors.text }}>{help.label}</Text>
          {(!wide || danger) && !!help.hint && <Text style={{ fontSize: 12, lineHeight: 20, color: colors.muted }}>{help.hint}</Text>}
        </View>
        {/* The radio: a ring, filled when chosen. */}
        <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, backgroundColor: on ? colors.action : undefined, borderColor: on ? colors.action : colors.field, alignItems: "center", justifyContent: "center" }}>
          {on && <Icon name="check" size={14} color="#fff"/>}
        </View>
      </Pressable>
    );
  };
  const closedAddress = chosen === "no_answer" && addressClosed;
  const chosenLabel = closedAddress ? addressHelp.label : chosen ? (statusHelp[chosen]?.label || statuses[chosen].label) : "";
  const next=order.status==="in_delivery"?"delivered":"in_delivery";
  const inactive = busy || !chosen || !allowed.includes(chosen);
  const value = cancelling ? reason : note;
  const missing = required && !value.trim();
  const submit = () => {
    if (!chosen || inactive) return;
    if (missing) {
      setError(cancelling ? "اكتب سبب الإلغاء" : "اكتب الملاحظة");
      return;
    }
    const reminder = reminderAllowed && minutes ? minutes : undefined;
    if (closedAddress) {
      if (readsNote && publicNote.trim().length > 200) { setError("ملاحظة الزبون 200 حرف على الأكثر"); return; }
      onSave(chosen, value, reminder, addressClosedAttempt(order, publicNote));
      return;
    }
    onSave(chosen, value, reminder);
  };
  const action = busy ? "جارٍ الحفظ…" : !chosen ? "اختر الحالة" : cancelling ? "مراجعة الإلغاء" :
    closedAddress ? "تسجيل العنوان المغلق" : chosen==="no_answer" ? "تسجيل عدم الرد" : chosen==="closed" ? "تسجيل إغلاق الهاتف" : "احفظ: " + chosenLabel;
  const footer=<View style={[s.row,{gap:9,flexWrap:"wrap"}]}>
    {allowed.includes("cancelled")&&<Pressable accessibilityRole="radio" testID="status-choice-cancelled" aria-checked={cancelling} accessibilityLabel="إلغاء الطلب"
      accessibilityState={{checked:cancelling,disabled:busy}} disabled={busy}
      onPress={()=>{setMinutes(0);setChosen(cancelling?null:"cancelled");setError("");listRef.current?.scrollTo({y:0,animated:motion})}}
      style={{minHeight:52,justifyContent:"center",paddingHorizontal:dense?6:9,borderRadius:14,
        borderWidth:1,borderColor:cancelling?colors.red:"transparent",backgroundColor:cancelling?colors.dangerFill:undefined}}>
      <Text style={{fontWeight:"700",fontSize:14,color:colors.red}}>إلغاء الطلب</Text>
    </Pressable>}
    <Pressable testID="status-submit" accessibilityRole="button"
      accessibilityLabel={busy || !chosen ? action : cancelling ? "تأكيد إلغاء الطلب" : "احفظ: " + chosenLabel}
      accessibilityHint={cancelling?"راجع السبب قبل تأكيد الإلغاء":undefined}
      accessibilityState={{disabled:inactive,busy}} disabled={inactive} onPress={submit}
      style={({pressed})=>[s.row,{flex:1,minHeight:52,paddingHorizontal:9,borderRadius:14,gap:6,justifyContent:"center",
        opacity:pressed?.78:1,backgroundColor:inactive||missing?colors.card:cancelling?colors.dangerAction:colors.action}]}>
      {busy?<SavingCue color={colors.muted}/>:<Icon name={cancelling?"info":"checkc"} size={19} color={inactive||missing?colors.muted:"#fff"}/>}
      <Text accessibilityLiveRegion="polite" style={{fontWeight:"700",fontSize:16,flexShrink:1,color:inactive||missing?colors.muted:"#fff"}}>{action}</Text>
    </Pressable>
  </View>;
  return <Sheet edge="details" title="تغيير الحالة" scrollRef={listRef} closeDisabled={busy} closeRef={closeRef} headerTools={tools} onClose={onClose} footer={footer}>
    {picker}
    {more&&<Card><Text style={{fontWeight:"700"}}>{order.customer_name} · {order.customer_phone}</Text>
      <Text>{order.customer_address||area}</Text>
      <Button label="تفاصيل الطلب" outline onPress={()=>onOpenOrder?.(order.id)}/>
    </Card>}
    <View style={{gap:dense?6:9,marginTop:dense?0:3}} accessibilityRole="radiogroup">
      <Band style={{gap:dense?5:8,padding:dense?10:14}}>
        <View style={[s.row,{justifyContent:"space-between"}]}>
          <Text style={{color:"#fff",fontWeight:"700",fontSize:17,flex:1}}>{order.customer_name}{!!area&&<Text style={{fontWeight:"400",color:"#fff",fontSize:15}}>{" · "+area}</Text>}</Text>
          <Text style={{backgroundColor:"#fff",color:colors.navy,borderRadius:7,fontSize:13,paddingHorizontal:7,paddingVertical:3,fontWeight:"700"}}>{statusLook(order).label}</Text>
        </View>
        <View style={[s.row,{justifyContent:"space-between",flexWrap:"wrap"}]}>
          <Text style={{color:"#fff",fontSize:14}}>{customerReply?replyStamp(customerReply).title:paymentLabels[order.payment_method||"cash"]}</Text>
          <Text style={{color:"#fff",fontWeight:"700"}}>{blocked?"التحصيل موقوف":awaitingPayment(order)?"راجع الدفع":cashDue(order)>0?money(cashDue(order),currency):"لا تحصيل نقدي"}</Text>
        </View>
        {!chosen&&!blocked&&<View style={[s.row,{borderTopWidth:1,borderTopColor:"#ffffff40",paddingTop:9,gap:5,flexWrap:"wrap"}]}>
          {["استلام","قيد التوصيل","تسليم"].map((item,i)=><React.Fragment key={item}>
            {i>0&&<View style={{height:1,flex:1,backgroundColor:"#ffffff50"}}/>}
            <Icon name={["checkc","motorcycle","flag"][i]} color={i===0?"#9CE8C7":"#fff"} size={15}/>
            <Text style={{fontWeight:i===(order.status==="in_delivery"?1:0)?"700":"400",fontSize:13,color:"#fff"}}>{item}</Text>
          </React.Fragment>)}
        </View>}
      </Band>
      {blocked&&<Text style={{color:colors.red}}>التنفيذ والتحصيل موقوفان بانتظار المراجعة</Text>}
      {chosen&&<Motion identity={closedAddress?"address_closed":chosen} fill={false}>
        <View style={{padding:12,borderWidth:1,borderRadius:16,borderColor:colors.border,backgroundColor:colors.card,gap:8}}>
          <View style={[s.row,{gap:6}]}>
            <Icon name="checkc" size={18} color={cancelling?colors.red:colors.primary}/>
            <Text accessibilityLiveRegion="polite" style={{flex:1,fontWeight:"700",fontSize:16,color:cancelling?colors.red:colors.primary}}>{chosenLabel}</Text>
            <Pressable accessibilityRole="button" testID="status-change" disabled={busy}
              onPress={()=>{setChosen(null);setMinutes(0);setError("");expand(false)}}
              style={({pressed})=>[s.row,{minHeight:48,paddingHorizontal:9,borderRadius:12,backgroundColor:pressed?colors.pressed:colors.soft}]}>
              <Text style={{color:colors.primary,fontWeight:"700"}}>تغيير</Text>
            </Pressable>
          </View>
          {cancelling?<><View style={[s.row,{padding:11,gap:7,borderRadius:12,backgroundColor:colors.dangerFill}]}>
              <Icon name="info" size={17} color={colors.red}/>
              <Text style={{color:colors.red,fontSize:14,flex:1}}>يخرج الطلب من الجولة بعد المراجعة والتأكيد.</Text>
            </View>
            <Text style={{fontSize:15,fontWeight:"700"}}>سبب الإلغاء · مطلوب</Text>
            <View style={[s.row,{gap:5,flexWrap:"wrap"}]}>
              {["طلب الزبون الإلغاء","طلب مكرّر"].map((item,i)=><Pressable key={item}
                accessibilityRole="button" disabled={busy} accessibilityState={{selected:reason===item}}
                onPress={()=>{setReason(item);setError("")}}
                style={[s.row,{minHeight:48,flexGrow:i?1:1.3,justifyContent:"center",borderRadius:12,paddingHorizontal:6,
                  borderWidth:1,borderColor:reason===item?colors.primary:colors.border,backgroundColor:reason===item?colors.soft:colors.paper}]}>
                <Text style={{fontWeight:"700",fontSize:13,color:colors.primary}}>{item}</Text>
              </Pressable>)}
            </View>
          </>:contact?<>{reminderAllowed&&<>
            <View style={[s.row,{flexWrap:"wrap",justifyContent:"space-between"}]}>
              <Text style={{fontWeight:"700",fontSize:15}}>ذكّرني بالاتصال</Text>
              <Text accessibilityLiveRegion="polite" style={{color:colors.primary,fontSize:13}}>
                {minutes?"الساعة "+replyClock(new Date(previewTime+minutes*60000).toISOString(),true):existing?"تذكيرك "+replyClock(existing.due_at,true):"بلا تذكير"}
              </Text>
            </View>
            <View style={[s.row,{gap:5,flexWrap:"wrap"}]} accessibilityRole="radiogroup">
              {([0,15,30,60] as const).map(m=><Pressable key={m} testID={"status-reminder-"+m}
                accessibilityRole="radio" aria-checked={minutes===m} accessibilityState={{checked:minutes===m,disabled:busy}} disabled={busy}
                onPress={()=>{setPreviewTime(Date.now());setMinutes(m)}}
                style={[s.row,{flexGrow:m?1.25:1,minHeight:48,paddingHorizontal:7,justifyContent:"center",borderWidth:1,
                  borderColor:minutes===m?colors.action:colors.border,borderRadius:12,backgroundColor:minutes===m?colors.action:colors.paper}]}>
                <Text style={{fontWeight:"700",fontSize:14,color:minutes===m?"#fff":colors.primary}}>
                  {m===0?existing?"إبقاء":"بلا":m===60?"ساعة":m+" د"}
                </Text>
              </Pressable>)}
            </View>
          </>}
          {/* Her note only on her own app's order; a seller's closed address promises no note and sends no
              no-answer WhatsApp text, which would say the wrong thing. */}
          {closedAddress?readsNote&&<PublicNoteField value={publicNote} onChange={(v)=>{setPublicNote(v);setError("")}} disabled={busy}/>:
          <Pressable accessibilityRole="button" accessibilityLabel="معاينة رسالة واتساب" accessibilityState={{expanded:fullMessage}}
            onPress={()=>expand(!fullMessage)}
            style={[s.row,{padding:10,borderRadius:12,backgroundColor:colors.soft,alignItems:"flex-start",gap:6}]}>
            <Icon name="wa" size={17}/><Text numberOfLines={fullMessage?undefined:2} style={{flex:1,fontSize:13.6,lineHeight:22,color:colors.primary}}>
              {fullMessage?message:message?.replace(/\s+/g," ")}
            </Text>
          </Pressable>}</>:<Text accessibilityLiveRegion="polite" style={s.muted}>{statusHelp[chosen]?.hint}</Text>}
          {!contact&&!cancelling&&<Text style={{fontSize:13,fontWeight:"700",color:colors.muted}}>
            {required?"الملاحظة (مطلوبة)":"ملاحظة (اختيارية)"}
          </Text>}
          <TextInput
            accessibilityLabel={cancelling ? "سبب الإلغاء" : "ملاحظة الحالة"}
            value={value}
            editable={!busy}
            onChangeText={(v) => { if(cancelling)setReason(v);else setNote(v); if (v.trim()) setError(""); }}
            multiline
            placeholderTextColor={contact ? colors.primary : colors.muted}
            onFocus={()=>setEditing(true)} onBlur={()=>setEditing(false)}
            autoFocus={initial === "cancelled" && cancelling}
            placeholder={cancelling ? "اكتب هنا…" : contact ? "＋  إضافة ملاحظة اختيارية" : "مثلاً: طلب التوصيل بعد الخامسة"}
            style={[s.input, {height:required?72:60,textAlignVertical:"top",backgroundColor:colors.bg,borderRadius:12},
              contact&&!editing&&!note?{height:48,minHeight:48,borderWidth:0,textAlign:"center",textAlignVertical:"center",
                paddingVertical:12,fontWeight:"700",fontSize:14,backgroundColor:colors.bg}:null,
              error ? {borderColor:colors.red,borderWidth:2}:null]}
          />
          {!!error && <Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>}
        </View>
      </Motion>}
      {allowed.includes(next)&&<>
        <Text style={[s.muted,{fontWeight:"700",marginTop:4}]}>الخطوة التالية</Text>
        <View style={[s.row,{gap:8,flexWrap:"wrap"}]}>{row(next)}</View>
      </>}
      <Text style={[s.muted,{fontWeight:"700",marginTop:4}]}>التواصل والمتابعة</Text>
      <View style={[s.row,{flexWrap:"wrap",gap:9}]}>
        {allowed.filter(k=>k!==next&&k!=="cancelled"&&k!=="delivered"&&k!=="in_delivery")
          .flatMap(k=>k==="no_answer"&&order.fulfillment_type!=="shipping"?[row(k),row(k,true)]:[row(k)])}
        <Pressable accessibilityRole="button" disabled={!onNote||busy} onPress={onNote} accessibilityState={{disabled:!onNote||busy}}
          style={[s.row,{minHeight:dense?50:58,gap:dense?5:7,borderWidth:1,borderColor:colors.border,flexGrow:1,flexBasis:wide?"46%":"100%",backgroundColor:colors.card,borderRadius:14,padding:dense?7:10}]}>
          <View style={{width:dense?26:34,height:dense?26:34,borderRadius:10,alignItems:"center",justifyContent:"center",backgroundColor:colors.soft}}>
            <Icon name="note" size={18}/>
          </View><View style={{flex:1}}><Text style={{fontWeight:"700",fontSize:dense?13.5:15}}>ملاحظة فقط</Text>
          {!onNote&&!wide&&<Text style={s.muted}>أثناء التوصيل</Text>}</View>
          <Icon name="leftArrow" size={16} color={colors.muted}/>
        </Pressable>
      </View>
      {(!chosen||more)&&<Card style={{paddingVertical:3,paddingHorizontal:12,gap:1,elevation:0,shadowOpacity:0}}>
        <View style={[s.row,{justifyContent:"space-between"}]}>
          <Text style={{fontWeight:"700"}}>آخر حركة</Text><Tool plain icon="replyHistory" label="سجل الطلب" caption={loading?"تحميل…":historyError?"إعادة المحاولة":history?"طي السجل":"السجل"} disabled={loading} onPress={toggleHistory}/>
        </View>
        <View style={[s.row,{gap:6,paddingBottom:8}]}>
          <Icon name="clock" size={16} color={colors.muted}/>
          <Text style={[s.muted,{flex:1,fontSize:14}]}>{order.status==="assigned"?"استلام الطلب":statusLook(order).label} · {replyClock(order.status_at||order.created_at,true)}</Text>
        </View>
        {loading&&<ListLoading label="جارٍ تحميل السجل" count={1} lines={1} amount={false}/>}
        {!!historyError&&<Text accessibilityRole="alert" style={{color:colors.red}}>{historyError}</Text>}
        {history?.map((e,i)=><Text key={e.id||i}>{statuses[e.status]?.label||e.status} · {date(e.created_at)} {e.note||""}</Text>)}
        {history?.length===0&&<Text style={s.muted}>لا أحداث مسجّلة</Text>}
      </Card>}
      {!chosen&&<View style={[s.row,{gap:6,paddingHorizontal:12,marginTop:8}]}><Icon name="info" size={16} color={colors.muted}/><Text style={[s.muted,{flex:1,fontSize:14}]}>اختر إجراءً، ثم راجع التفاصيل قبل الحفظ.</Text></View>}
      {(more||!customerReply||!allowed.includes(next))&&allowed.filter(k=>k!==next&&(k==="delivered"||k==="in_delivery")).map(k=><View key={k} style={s.row}>{row(k)}</View>)}
    </View>
  </Sheet>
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
      <Card>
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
          if (!direct && order.order_source === "marketer_app" && (amount(total) ?? Infinity) >= Number(order.total)) {
            setError("يمكن طلب تخفيض الإجمالي فقط بعد مراجعة الإدارة");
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
  onDial, onDoor,
  onClose,closeRef,onNote,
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
  onPublicNote,
}: {
  order: Order;
  snapshot: Snapshot;
  /** The note the customer reads on her order (her own app's orders only); absent when read-only. */
  onPublicNote?: (note: string) => Promise<void>;
  customerReply?:OrderReply;
  onDial?:()=>void;
  onDoor?:()=>void;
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
} & OrderFrame) {
  const { colors, s } = useTheme();
  const [events, setEvents] = useState<OrderEvent[] | null>(null),
    [historyLimit, setHistoryLimit] = useState(50),
    [show, setShow] = useState(false),
    [error, setError] = useState("");
  const [manage,setManage]=useState(false);
  const {width:detailWidth,fontScale:detailScale}=useWindowDimensions();
  const inlineTools=detailWidth/detailScale>=352;
  const tight=detailWidth<355&&detailScale<=1.05;
  const [pay,setPay]=useState(false);
  const {tools,picker}=useOrderTools(o,{snapshot,onOpenOrder,closeRef,onClose},()=>setManage(!manage));
  const [disputedOrder, setDisputedOrder] = useState<string | null>(null);
  const [rapid, setRapid] = useState<RapidOrders>();
  // Until its offers are read nobody knows whether it is a fast one, and it is not called an ordinary one.
  const ways = o.delivery_mode==="door" || !!rapid;
  const [changeOpen,setChangeOpen]=useState(false);
  const directReply=o.fulfillment_type!=="shipping" && openStatuses.includes(o.status) ? customerReply : undefined;
  const disputed = (!directReply && disputedOrder === o.id) || directReply?.review || directReply?.approval==="dispute" || directReply?.approval==="unknown";
  const canCount = !disputed && !awaitingPayment(o) && cashDue(o)>0 && openStatuses.includes(o.status) && (!o.payment_method||o.payment_method==="cash");
  const note = fulfillmentNote(o);
  const currency = snapshot.settings.currency || "",
    pending = snapshot.prices.find(
      (p) => p.order_id === o.id && p.status === "pending",
    ),
    last = snapshot.prices.find((p) => p.order_id === o.id),
    status = statusLook(o),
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
  const area=snapshot.operations?.areas?.find(a=>a.id===o.area_id)?.name;
  const totalQty=o.order_items.reduce((n,i)=>n+Number(i.qty),0);
  const pieceLabel=totalQty===1?"قطعة واحدة":totalQty===2?"قطعتان":totalQty+(totalQty>=3&&totalQty<=10?" قطع":" قطعة");
  const createdLabel=replyClock(o.created_at,true);
  const images=React.useMemo(()=>{
    const products=new Map(snapshot.stock.map(r=>[r.product_id,r]));
    return new Map(o.order_items.map(item=>[item.id,orderPhoto(item,products.get(item.product_id))]));
  },[snapshot.stock,o.order_items]);
  const [missing,setMissing]=useState<string[]>([]);
  const share=()=>void Share.share({message:orderShareText(o,currency)}).catch(()=>onError("تعذّرت المشاركة"));
  const timeline=show?<View style={{ gap: 8 }}>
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
        </View>:null;
  const paymentDetails=<Card style={{ gap: 8 }}>
          <View style={[s.row, { justifyContent: "space-between", gap: 8 }]}>
            <Text style={{ fontWeight: "700" }}>التوصيل والدفع</Text>
            <Text style={s.muted}>{paymentLabels[o.payment_method||"cash"]}</Text>
          </View>
          <PaymentPills order={o} testID="detail-pay" />
          {o.delivery_mode === "door" && !!doorLine(o.door_address) && <Text style={s.muted}>باب المنزل: {doorLine(o.door_address)}</Text>}
          {adminPayment(o) && <Text style={s.muted}>{adminPaymentNote(o)}</Text>}
          {!adminPayment(o) && prepaidPaid(o) && <Text style={s.muted}>دفع الزبون مسبقاً{o.paid_at ? " · " + date(o.paid_at) : ""}؛ لا تحصيل عند الباب، ويبقى ثمن المنتجات على عهدتك للإدارة.</Text>}
          {onPayment && !readonly && !disputed && canOpenPayment(o) && <Button label={paymentAction(o)} icon="checkc" onPress={() => onPayment("confirm")} />}
          {onPayment && !readonly && !disputed && canChangePayment(o) && <Button outline label="تغيير طريقة الدفع" icon="wallet" onPress={() => onPayment("method")} />}
        </Card>;
  const management=<>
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
          {!pending && o.order_source === "marketer_app" && directReply?.can_correct &&
            (directReply.issue === "price" || directReply.issue === "both") && o.payment_status !== "paid" && (
            <Button label="طلب تخفيض الإجمالي من الإدارة" icon="tag" outline disabled={readonly}
              onPress={() => onPrice("request")} />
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
      </>;
  const footer=directReply?<View style={[s.row,{gap:9}]}>
    <Button field label="تغيير الحالة" icon="flag" style={{flex:1,minHeight:52}} disabled={readonly} onPress={onStatus}/>
    <Button field label="ملاحظة" icon="note" outline disabled={readonly} onPress={onNote??onStatus}/>
  </View>:undefined;
  return <Sheet title="تفاصيل الطلب" onClose={onClose} closeRef={closeRef} headerTools={tools} edge={directReply?"details":false} footer={footer}>
    {picker}
    <View style={{gap:tight?5:9}}>
      <View style={{gap:8}}>
        {directReply?<View style={[s.row,{gap:6,flexWrap:"wrap",marginVertical:-6}]}>
          <View><StatusBadge label={statusLabel} tone={tone} icon={status.icon}/></View>
          <Text style={[s.muted,{flex:1}]}>{createdLabel&&!createdLabel.includes(" · ")?"اليوم · ":""}{createdLabel}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{expanded:show}} onPress={()=>show?setShow(false):load()}
            style={[s.row,{minHeight:44,gap:6}]}>
            <Icon name="replyHistory" size={16}/><Text style={{fontWeight:"700",color:colors.primary,fontSize:13}}>{show?"طي سجل الطلب":"سجل الطلب"}</Text>
          </Pressable>
        </View>:
        <View style={[s.row, { justifyContent: "space-between", flexWrap:"wrap", gap:6 }]}>
          <View style={{maxWidth:"100%"}}>
            <StatusBadge label={statusLabel} tone={tone} icon={isRestored(o) ? "undo" : status.icon} />
          </View>
          <Text style={[s.muted,{maxWidth:"100%"}]}>#{o.order_no} · {date(o.created_at)}</Text>
        </View>}
        {directReply?<LinearGradient colors={[colors.navy,colors.dark?colors.action:colors.primary]} start={{x:0,y:0}} end={{x:1,y:1}} style={{paddingHorizontal:tight?10:15,paddingVertical:tight?6:11,borderRadius:17,gap:tight?4:8}}>
          <View style={[s.row,{justifyContent:"space-between",flexWrap:"wrap",gap:4}]}>
            <Pressable testID="details-door" accessibilityRole="button" disabled={!onDoor||!!disputed} accessibilityLabel={"عند الباب · "+(disputed?"مراجعة معلقة":money(cashDue(o),currency))} onPress={onDoor} style={{flexShrink:1,minHeight:48}}>
              <View style={[s.row,{gap:5,flexWrap:"wrap"}]}><Text style={{color:"#fff",fontSize:13.6}}>{disputed?"التحصيل موقوف":awaitingPayment(o)?"بانتظار الدفع":cashDue(o)>0?"المطلوب من الزبون":"لا تحصيل"}</Text>
              {!!onDoor&&!disputed&&<View style={[s.row,{backgroundColor:colors.accent,borderRadius:9,paddingHorizontal:7,paddingVertical:3,gap:3}]}>
                <Icon name="home" size={14} color={colors.onAccent}/>
                <Text style={{fontWeight:"700",fontSize:13,color:colors.onAccent}}>عند الباب</Text>
              </View>}</View>
              {!disputed && !awaitingPayment(o)&&<Text testID="order-cash-due" adjustsFontSizeToFit minimumFontScale={.72} numberOfLines={1} style={{color:"#fff",fontSize:tight?23:25.6,fontWeight:"700"}}>{money(cashDue(o),"")}<Text style={{fontSize:17,fontWeight:"700",color:"#fff"}}>{"\u00a0"+currency}</Text></Text>}
            </Pressable>
            {canCount&&<Pressable accessibilityRole="button" accessibilityLabel="احسب الباقي" accessibilityState={{expanded:changeOpen}} onPress={()=>setChangeOpen(!changeOpen)}
              style={[s.row,{minHeight:48,gap:6,paddingHorizontal:12,borderRadius:12,borderWidth:1,borderColor:"#ffffff55",backgroundColor:"#ffffff18"}]}>
              <Icon name="calc" color="#fff" size={18}/><Text style={{color:"#fff",fontSize:14.5,fontWeight:"700"}}>الباقي</Text>
            </Pressable>}
          </View>
          <View style={[s.row,{borderTopWidth:1,borderTopColor:"#ffffff40",paddingTop:tight?3:6,justifyContent:"space-between",flexWrap:"wrap"}]}>
            <View style={[s.row,{gap:5}]}><Icon name="wallet" color={colors.accent} size={15}/><Text style={{color:"#fff",fontSize:12.4}}>{paymentLabels[o.payment_method||"cash"]}</Text></View>
            <View importantForAccessibility={ways?"auto":"no-hide-descendants"} style={[s.row,{gap:5,opacity:ways?1:0}]}><Icon name="truck" color={colors.accent} size={15}/><Text testID="order-way" style={{color:"#fff",fontSize:12.4}}>{o.delivery_mode==="door"?"لباب المنزل":rapid?.has(o.id)?"سريع":"عادي"}</Text></View>
            <View style={[s.row,{gap:5}]}><Icon name="box" color={colors.accent} size={15}/><Text style={{color:"#fff",fontSize:12.4}}>{pieceLabel}</Text></View>
          </View>
        </LinearGradient>:<View style={[s.row,{flexWrap:"wrap",gap:8,justifyContent:"space-between"}]}>
          <View style={[s.row,{gap:4,flexShrink:1}]}><Text style={{ fontWeight: "700", fontSize: 18,flexShrink:1 }}>{o.customer_name}</Text><TrustedMark variant="icon" trusted={isTrustedCustomer(o)} testID="order-trusted" /></View>
          <View><Text style={s.muted}>{disputed?"التحصيل موقوف":awaitingPayment(o)?"بانتظار الدفع":cashDue(o)>0?"للتحصيل":"لا تحصيل"}</Text>
            {!disputed && !awaitingPayment(o) && <Text style={{fontWeight:"700",fontSize:19}}>{money(cashDue(o),currency)}</Text>}</View>
        </View>}
      </View>
      {directReply&&<CustomerReply order={o.id} detail disabled={readonly} reply={directReply}
        info={{number:o.order_no,total:o.total,paid:o.payment_status==="paid",area:snapshot.operations?.areas?.find(a=>a.id===o.area_id)?.name,order:o,currency}}/>}
      {directReply&&canCount&&changeOpen&&<Modal visible transparent onRequestClose={()=>setChangeOpen(false)}>
        <Sheet title="احسب الباقي" edge onClose={()=>setChangeOpen(false)}>
          <CashCheck key={o.id} order={o} currency={currency} inline suggest/>
        </Sheet>
      </Modal>}
      <Express mode="detail" orders={snapshot.orders} omitReply={!!directReply} orderId={o.id} onRapidChange={setRapid} onHoldChange={setDisputedOrder} disabled={readonly} refresh={()=>onOpenOrder?.(o.id)}/>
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
      <Card style={{ gap: directReply?tight?2:6:10, paddingVertical:directReply?tight?5:9:12, ...(tight&&directReply?{paddingHorizontal:9}:{}) }}>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          {directReply&&<View style={[s.row,{gap:4,flex:1}]}><Text numberOfLines={2} style={{fontWeight:"700",fontSize:16,flexShrink:1}}>{o.customer_name}</Text>{isTrustedCustomer(o)&&(inlineTools?<View testID="order-trusted" style={[s.row,{gap:4,paddingHorizontal:7,paddingVertical:4,backgroundColor:colors.successFill,borderRadius:9}]}>
            <Icon name="shield" size={15} color={colors.green}/><Text style={{color:colors.green,fontSize:12,fontWeight:"700"}}>زبون موثوق</Text>
          </View>:<TrustedMark variant="icon" trusted testID="order-trusted"/>)}</View>}
          <Pressable accessibilityRole="button" accessibilityLabel={"اتصال " + o.customer_phone} onPress={onDial??(() => link("tel:" + o.customer_phone))} style={{ minHeight: 44, justifyContent: "center", flex:directReply?undefined:1,flexShrink:1 }}>
            <Text style={{ fontSize: directReply?15:20, fontWeight: "700", color: directReply?colors.primary:colors.green, writingDirection:"ltr", fontVariant: ["tabular-nums"] }}>{/^[0-9]+$/.test(o.customer_phone)?o.customer_phone:"\u2066"+o.customer_phone+"\u2069"}</Text>
          </Pressable>
          <CopyButton compact={!!directReply} value={o.customer_phone} label="الرقم" />
        </View>
        {!!(o.customer_address||directReply) && (
          <View style={[s.row, { alignItems: "flex-start" }]}>
            <Icon name="pin" size={16} color={colors.muted} />
            <Text style={{ flex: 1,alignSelf:"center" }}>{o.customer_address&&area&&!o.customer_address.includes(area)?area+" · ":""}{o.customer_address||<>{area?area+"  ":""}<Text style={{color:colors.warning,fontSize:13}}>العنوان غير مكتمل</Text></>}</Text>
            {!!o.customer_address&&<CopyButton value={o.customer_address} label="العنوان" />}
          </View>
        )}
        <View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
          {!!onDoor&&!directReply&&<Button testID="details-door" label="عند الباب" icon="home" outline style={{flexGrow:1}} onPress={onDoor}/>}
          {directReply&&<Button field compact style={{flex:1,minWidth:80,paddingHorizontal:0}} label="اتصال" icon={inlineTools?"phone":undefined} onPress={onDial??(()=>link("tel:"+o.customer_phone))}/>}
          <Button
            style={directReply?{ flex: 1,minWidth:tight?82:88 }:{ flexGrow: 1 }}
            label="واتساب" field={!!directReply} compact={!!directReply} color={directReply?colors.green:colors.action}
            disabled={disputed}
            outline={!!directReply}
            icon={inlineTools?"wa":undefined}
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
          {directReply&&!o.customer_address&&!o.map_url?<Button field compact icon={inlineTools?"pin":undefined} style={{flex:1.08,minWidth:tight?86:90}} label="طلب الموقع" outline disabled={disputed}
            onPress={()=>link("https://wa.me/"+phone(o.customer_phone,snapshot.settings.phone_country||"963")+"?text="+encodeURIComponent("مرحباً، ممكن ترسل موقع التسليم للطلب رقم "+o.order_no+"؟"))}/>
          :mapLink(o) && <Button style={directReply?{ flex: 1,minWidth:tight?84:90 }:{ flexGrow: 1 }} label="الخريطة" field={!!directReply} compact outline icon={inlineTools?"pin":undefined} onPress={() => link(mapLink(o)!)} />}
        </View>
      </Card>
      {!directReply&&<ProductCheck key={JSON.stringify([o.id,o.order_items.map(i=>[i.id,i.product_id,i.qty])])} order={o} currency={currency} area={area??undefined} blocked={!!disputed} stock={snapshot.stock}>
        {openStatuses.includes(o.status) && <OrderTool primary label="تغيير الحالة / ملاحظة" title="تغيير الحالة" icon="flag" disabled={readonly} onPress={onStatus}/>}
        <OrderTool label={show?"طي سجل الطلب":"سجل الطلب"} title={show?"طي السجل":"السجل"} icon="note" expanded={show}
          onPress={()=>show?setShow(false):load()}/>
      </ProductCheck>}
      {show&&(directReply?<Modal visible transparent onRequestClose={()=>setShow(false)}>
        <Sheet title={"سجل الطلب #"+o.order_no} edge onClose={()=>setShow(false)}>{timeline}</Sheet>
      </Modal>:timeline)}
      <Accordion title={directReply?"المنتجات":"المنتجات  "+pieceLabel} subtitle={directReply?pieceLabel:undefined} initiallyOpen testID="order-products"
        tool={directReply&&<ProductCheck compact key={JSON.stringify(o.order_items.map(i=>[i.id,i.product_id,i.qty]))} order={o} currency={currency} area={area??undefined} blocked={!!disputed} stock={snapshot.stock}/>}>
        {o.order_items.map((i) => (
          <View key={i.id} style={{ borderBottomWidth: 1, borderColor: colors.border }}>
            {directReply?<View style={[s.row,{paddingVertical:tight?3:6,gap:9,flexWrap:"wrap"}]}>
              {images.get(i.id)&&!images.get(i.id)?.mismatch&&!missing.includes(i.id)?<Image resizeMode="contain" source={{uri:images.get(i.id)!.uri}} onError={()=>setMissing(xs=>xs.concat(i.id))} style={{width:tight?48:60,height:tight?48:60,borderRadius:12}}/>:
                <View accessibilityLabel="الصورة غير متاحة" style={{width:tight?48:60,height:tight?48:60,backgroundColor:colors.warningFill,alignItems:"center",justifyContent:"center",borderRadius:12}}><Icon name="unavailable" color={colors.warning}/></View>}
              <View style={{flex:1,minWidth:84}}><Text style={{fontWeight:"700"}}>{i.products.name}</Text>
                {(!images.get(i.id)||images.get(i.id)?.mismatch||missing.includes(i.id))&&<Text style={{fontSize:12,color:colors.warning}}>{images.get(i.id)?.mismatch?"الصورة قيد المراجعة":"الصورة غير متاحة"}</Text>}</View>
              <View style={{maxWidth:"100%"}}>
                <Text style={{fontWeight:"700",fontVariant:["tabular-nums"]}}>{money(Number(i.qty)*Number(i.unit_price),"")}</Text>
                <Text style={[s.muted,{writingDirection:"ltr",fontSize:13}]}>{i.qty} × {money(i.unit_price,"")}</Text>
              </View>
            </View>:
            <View style={[s.row, { paddingVertical: 8 }]}>
              <Text style={{ fontWeight: "700", color: colors.primary }}>×{i.qty}</Text>
              <Text style={{ flex: 1 }}>{i.products.name}</Text>
              <Text style={{ fontVariant: ["tabular-nums"], color: isFreeItem(i) ? colors.primary : undefined }}>{money(i.unit_price, currency)}</Text>
            </View>}
            <PackLine item={i} />
            <OfferLine item={i} currency={currency} order={o} />
          </View>
        ))}
        <Text style={[s.muted,directReply?{fontWeight:"700",fontSize:13}:null]}>
          منتجات {money(o.items_total, directReply?"":currency)} + توصيل {money(o.delivery_fee, currency)}
          {Number(o.door_fee) > 0 ? ` (منها لباب المنزل ${money(o.door_fee, currency)})` : ""}
        </Text>
        {!!orderOfferLine(o, currency) && <Text style={{ color: colors.green, fontWeight: "700" }} testID="order-offer-line">{orderOfferLine(o, currency)}</Text>}
        {disputed ? <Text style={{ color: colors.red }}>التحصيل موقوف للمراجعة</Text> : !directReply&&<Text testID="order-cash-due" style={{ fontSize: 25, lineHeight: 40, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{adminPayment(o) ? "الإجمالي " + money(o.total, currency) : "المطلوب " + money(cashDue(o), currency)}</Text>}
        {!directReply&&canCount&&<CashCheck key={o.id} order={o} currency={currency}/>}
        <WalletPaidNote order={o} currency={currency} testID="order-wallet-note" />
      </Accordion>
      {directReply&&<View style={[s.row,{backgroundColor:colors.card,borderWidth:1,borderColor:colors.border,borderRadius:16,justifyContent:"space-evenly",flexWrap:"wrap"}]}>
        {([["الدفع","wallet",()=>setPay(!pay)],["مشاركة","share",share],["إدارة الطلب","sliders",()=>setManage(!manage)]] as const).map(([label,icon,action])=>
          <Pressable key={label} accessibilityLabel={label==="مشاركة"?"مشاركة ملخص الطلب":label} accessibilityRole="button" onPress={action} style={[s.row,{minHeight:48,gap:5}]}>
            <Icon name={icon} size={16}/><Text style={{fontSize:13,color:colors.primary}}>{label}</Text>
          </Pressable>)}
      </View>}
      {!directReply&&!!o.payment_method&&(o.payment_method!=="cash"||o.delivery_mode==="door"||canChangePayment(o))&&paymentDetails}
      {directReply&&pay&&<Modal visible transparent onRequestClose={()=>setPay(false)}>
        <Sheet edge title={"الدفع · #"+o.order_no} onClose={()=>setPay(false)}>{paymentDetails}</Sheet>
      </Modal>}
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
      {o.entry_channel === "customer" && openStatuses.includes(o.status) && <PublicNoteCard order={o} onSave={onPublicNote} />}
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
      {!directReply&&management}
      {directReply&&manage&&<Modal visible transparent onRequestClose={()=>setManage(false)}>
        <Sheet edge title={"إدارة الطلب #"+o.order_no} onClose={()=>setManage(false)}>
          {!!onDoor&&<Button label="عند الباب" icon="home" disabled={!!disputed} onPress={()=>{setManage(false);onDoor()}}/>}
          <Button label="طريقة الدفع" icon="wallet" outline onPress={()=>{setManage(false);setPay(true)}}/>
          {management}
          <Button label="مشاركة ملخص الطلب" icon="msg" outline onPress={share}/>
        </Sheet>
      </Modal>}
      {o.delivered_at && (
        <Text style={{ color: colors.green }}>
          سُلّم {date(o.delivered_at)}
        </Text>
      )}
      {!directReply&&<Button label="مشاركة ملخص الطلب" outline icon="msg" onPress={share}/>}
    </View>
  </Sheet>;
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
        <View style={{ position: "absolute", right: 14, left: 14, height: 4, borderRadius: 2, backgroundColor: colors.rule }} />
        <Animated.View style={{ position: "absolute", right: 14, height: 4, borderRadius: 2, backgroundColor: ink, width: fill.interpolate({ inputRange: [0, 1], outputRange: ["0%", "92%"] }) }} />
        <View style={{ flexDirection: "row-reverse", justifyContent: "space-between" }}>
          {steps.map((label, i) => (
            <View key={label} style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: i <= at ? ink : colors.paper, borderWidth: 2, borderColor: i <= at ? ink : colors.rule }}>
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
