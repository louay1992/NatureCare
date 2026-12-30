import React, { useEffect, useState } from "react";
import { AppState, PanResponder, Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, MapPin, Pause, Phone, Play, ReceiptText } from "lucide-react-native";
import Svg, { Circle, Path } from "react-native-svg";
import Animated, { cancelAnimation, Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { DuplicateMark, PumpCounter, TrustedMark, duplicateNumbers, isTrustedCustomer } from "@naturecare/ui";
import { readyText, replyLabel, type OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { JasmineIcon } from "../../design/JasmineIcon";
import { useFeedback } from "../../design/Feedback";
import { formatDate, formatMoney, isolateLtr } from "../../design/format";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { continuous } from "../../design/tokens";
import type { Order } from "../model";
import { dragClickGuard } from "../storefront/navigationGeometry";
import { useCorners, usePalette } from "../../design/Theme";
import { PaymentTags } from "../storefront/CheckoutChoices";
import { paymentTags } from "../storefront/checkoutOptions";
import { OrderFollowupView, useOrderFollowup } from "../storefront/OrderReviewPanel";
import { OrderHoldTag } from "../storefront/StockNotice";
import type { OrderHold } from "../storefront/stockAvailability";
import { useStableCallback } from "../stable";
import { rtlRow } from "../storefront/controls";
import { deliveredProfit } from "../storefront/orderHistory";
import { deliveryPriority, itemCount, statusTime, deliveryInterval, type OrderProducts, type Density } from "../storefront/ordersJasmine";
import { pine, useBand, Label, OrderArt, OrderLines, tap } from "./OrdersJasmine";

const Dial = Animated.createAnimatedComponent(Circle);
const Road = Animated.createAnimatedComponent(Path);
const line = "rgba(241,211,139,0.24)";

function Clock({ cycle, running, playing, toggle }: { cycle: string; running: boolean; playing: boolean; toggle: () => void }) {
  const { honey } = useBand();
  const left = useSharedValue(88);
  const motion = useAnimatedProps(() => ({ strokeDashoffset: left.get() }));
  useEffect(() => {
    left.set(88);
    if (running) left.set(withTiming(0,{ duration: deliveryInterval,easing:Easing.linear }));
    return () => cancelAnimation(left);
  },[running,left,cycle]);
  const Icon = playing ? Pause : Play;
  return <Pressable accessibilityRole="button" accessibilityLabel={playing ? "إيقاف التنقّل التلقائي" : "تشغيل التنقّل التلقائي"}
    onPress={toggle} style={({ pressed }) => [s.hit,pressed && tap]}>
    <Svg width={34} height={34} style={{position:"absolute"}} viewBox="0 0 34 34">
      <Circle cx={17} cy={17} r={14} stroke="#ffffff47" fill="none" />
      <Dial cx={17} cy={17} r={14} stroke={honey} fill="none" strokeWidth={1.4} strokeDasharray="88 88"
        rotation={-90} origin="17, 17" animatedProps={motion} />
    </Svg>
    <Icon color={honey} size={12} fill={honey} />
  </Pressable>;
}

function Figure({ amount, title, hidden, gold }: { amount: number; title: string; hidden: boolean; gold?: boolean }) {
  const { cream, honey, mist } = useBand();
  const color = gold ? honey : cream;
  return <View style={{ alignItems: "flex-end", maxWidth: "100%" }}>
    <Label size={11.5} color={mist}>{title}</Label>
    {!hidden && Number.isInteger(amount) && amount >= 0 && amount < 10000000
      ? <PumpCounter size={15} pace="meter" value={amount} color={color} />
      : <Label bold size={15} numeric color={color}>{hidden ? "••••" : formatMoney(amount)}</Label>}
  </View>;
}

export type DeliveryFocus = { id?: string; paused?: boolean; direction?: number };

type DeliveryMark = { pinned?: boolean; due?: number };

// Grouped deliveries replace their list cards. The currently visible order keeps the same
// payment, trust, duplicate, stock and scheduling signals. Never fetch all slides in advance.
function DeliverySignals({ order, reply, hold, revision, mark, now, open, pause }: {
  order: Order; reply?: OrderReply; hold?: OrderHold; revision: number; mark?: DeliveryMark; now: number;
  open: () => void; pause: () => void;
}) {
  const c = usePalette(), { honey, mist } = useBand();
  const followup = useOrderFollowup(order,revision);
  const duplicates = duplicateNumbers(order), trusted = isTrustedCustomer(order);
  const replyText = reply ? [replyLabel(reply),readyText(reply)].filter(Boolean).join(" · ") : "";
  const reminder = mark?.due ? (mark.due <= now ? "حان موعد المتابعة" : "تذكير · " + formatDate(new Date(mark.due).toISOString())) : "";
  const badges = paymentTags(order.payment).length > 0 || !!duplicates.length || trusted || mark?.pinned || !!reminder;
  if (!badges && !replyText && !hold && !followup.value && !followup.failed) return null;
  return <Pressable accessibilityRole="button" onFocus={pause} onPressIn={pause} onPress={open}
    style={({ pressed }) => [{ minHeight:44, paddingBottom:7, justifyContent:"center", gap:5 },pressed && tap]}>
    {badges && <View style={[rtlRow,{flexWrap:"wrap",gap:5}]}>
      <PaymentTags payment={order.payment} />
      <DuplicateMark orders={duplicates} testID={"duplicate-" + order.id} />
      <TrustedMark trusted={trusted} testID={"trusted-" + order.id} />
      {(mark?.pinned || !!reminder) && <Label bold color={honey} size={12}>{[mark?.pinned && "مثبّت",reminder].filter(Boolean).join(" · ")}</Label>}
    </View>}
    {!!replyText && <Label size={12} color={mist}>{replyText}</Label>}
    {(!!hold || !!followup.value) && <View style={{backgroundColor:c.surface,borderRadius:12,padding:8,gap:5}}>
      {hold && <OrderHoldTag hold={hold} />}
      {followup.value && <OrderFollowupView followup={followup.value} compact />}
    </View>}
    {followup.failed && <Label color={mist} size={12}>افتحي الطلب لإعادة تحميل موعد التوصيل.</Label>}
  </Pressable>;
}

export function DeliveryCard({ rows, profit, active, folded, fold, focus, select, replies, products, density, hidden, open, menu, bill, contact, holds, marks, now, revision }: {
  holds: Record<string,OrderHold>; marks: Record<string,DeliveryMark>; now: number; revision: number;
  rows: Order[]; profit: number; active: boolean; folded: boolean; fold: () => void; focus: DeliveryFocus; select: (v: DeliveryFocus) => void;
  replies?: Record<string,OrderReply> | null; products: OrderProducts; density: Density; hidden: boolean;
  open: (id: string) => void; menu: (id: string) => void; bill: (id: string) => void; contact: (id: string) => void;
}) {
  const reduced = useReducedMotionSetting(), tick = useFeedback(), corners = useCorners();
  const [guard] = useState(() => dragClickGuard<string>());
  const [foreground,setForeground] = useState(() => AppState.currentState === "active" || AppState.currentState == null);
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => setForeground(state === "active"));
    return () => sub.remove();
  },[]);
  const { ground, cream, honey, mist } = useBand();
  const count = rows.length;
  const index = Math.max(0, rows.findIndex(item => item.id === focus.id));
  const order = rows[index];
  const id = order.id;
  const playing = !reduced && !focus.paused;
  const running = playing && active && foreground && count > 1 && !folded;
  const next = rows[(index + 1) % count].id;
  useEffect(() => {
    if (!running) return;
    const timeout = setTimeout(() => select({ id: next, paused: false, direction: 1 }),deliveryInterval);
    return () => clearTimeout(timeout);
  },[running,select,next,id]);
  const pause = () => { if (playing || focus.id !== id) select({ ...focus,id,paused:true }); };
  function shift(direction: number) {
    tick();
    select({ id: rows[(index + direction + count) % count].id,paused:true,direction });
  }
  const position = useSharedValue(0), art = useSharedValue(0), dash = useSharedValue(0), reveal = useSharedValue(1);
  const contentStyle = useAnimatedStyle(() => ({ transform:[{translateX:position.get()}],opacity: reveal.get() }));
  const truckStyle = useAnimatedStyle(() => ({transform:[{translateX:art.get()},{translateY:-Math.abs(art.get())*0.19},{rotate:art.get()*-0.2+"deg"}]}));
  const roadMotion = useAnimatedProps(() => ({ strokeDashoffset: dash.get() }));
  useEffect(() => {
    const sign = focus.direction ?? 1;
    if (reduced || folded || !active) {
      position.set(0); art.set(0); dash.set(0); reveal.set(1);
      return;
    }
    position.set(-sign*30);
    position.set(withTiming(0,{ duration:370,easing:EASE_OUT }));
    reveal.set(0.4);
    reveal.set(withTiming(1,{ duration:280,easing:EASE_OUT }));
    art.set(withSequence(withTiming(sign*15,{duration:205}),withTiming(-sign*3,{duration:240}),withTiming(0,{duration:195})));
    dash.set(sign*44); dash.set(withTiming(0,{duration:715,easing:EASE_OUT}));
  },[id,active,folded,reduced,focus.direction,position,reveal,art,dash]);
  // Keep the gesture recogniser alive through the state update on press-in. A vertical pan
  // stays with FlashList. Presses and long presses are cancelled when a horizontal swipe wins.
  const handlers = useStableCallback(() => ({ pause,shift,count,reduced }));
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_,g) => handlers().count > 1 && g.numberActiveTouches === 1 &&
      Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy)*1.5,
    onPanResponderGrant: () => handlers().pause(),
    onPanResponderMove: (_,g) => { if (!handlers().reduced) position.set(Math.max(-40,Math.min(40,g.dx*0.3))); },
    onPanResponderRelease: (_,g) => {
      guard.dragEnd(Platform.OS === "web" ? "mouse" : "touch");
      if (Math.abs(g.dx)>40 || Math.abs(g.vx)>0.48 && Math.abs(g.dx)>15) handlers().shift(g.dx>0 ? 1 : -1);
      else position.set(withTiming(0,{ duration:175,easing:EASE_OUT }));
    },
    onPanResponderTerminate: () => position.set(0),
  }));
  const priority = deliveryPriority(order,replies?.[id]);
  const call = priority === 0, way = priority === 1;
  const state = call ? (replies?.[id]?.readiness === "call" ? "الزبون يطلب اتصالاً" : "تعذّر الوصول للزبون") : way ? "العنوان مغلق" :
    priority === 2 ? "جاهزة للاستلام" : "الطلب بالطريق";
  const Action = call ? Phone : way ? MapPin : ReceiptText;
  const press = () => { guard.pressIn("face");pause(); };
  const enter = () => { if (guard.allows("face")) { pause(); open(id); } }, quick = () => { pause(); menu(id); };
  const dots = Math.min(5,count), first = Math.min(Math.max(0,index-2),count-dots);
  return <LinearGradient testID="orders-delivery" colors={ground} start={{x:0,y:0}} end={{x:1,y:0.55}}
    style={[s.card,{borderRadius:folded ? corners.md + 3 : corners.lg + 4}]}>
    <OrderArt />
    <LinearGradient colors={["transparent",honey,"transparent"]} start={{x:0,y:0}} end={{x:1,y:0}} style={s.top} />
    <View style={s.heading}>
      <Pressable accessibilityRole="button" accessibilityLabel={`قيد التوصيل الآن، ${count}، ${folded ? "عرض البطاقة" : "عرض كقائمة"}`} accessibilityState={{expanded: !folded}} onPress={() => { pause(); tick(); fold(); }}
        style={({ pressed }) => [s.headButton,pressed && tap]}>
        <View style={[s.seed,{backgroundColor:honey}]} />
        <Label color={cream} bold size={14}>قيد التوصيل الآن</Label>
        <LinearGradient colors={["#fff3c7","#ebbf68"]} style={s.count}><Label bold numeric color={pine}>{count}</Label></LinearGradient>
        <View style={{flex:1}} />
        <View style={s.fold}><Label color={mist} size={11}>{folded ? "عرض البطاقة" : "عرض كقائمة"}</Label>
        {folded ? <ChevronDown size={16} color={cream} /> : <ChevronUp size={16} color={cream} />}</View>
      </Pressable>
      {!folded && <Pressable accessibilityRole="button" accessibilityLabel={"خيارات طلب "+order.order_no} onPress={quick} style={({ pressed }) => [s.hit,pressed && tap]}>
        <Ellipsis size={20} color={cream} />
      </Pressable>}
    </View>
    {!folded && <>
      <View {...pan.panHandlers} style={[s.panel,Platform.OS === "web" && ({touchAction:"pan-y pinch-zoom"} as ViewStyle)]}>
        <Pressable accessibilityRole="button" accessibilityLabel={"تفاصيل طلب " + order.order_no + "، " + order.customer_name + "، " + state}
          onPressIn={press} onFocus={pause} onLongPress={quick} onPress={enter} style={({ pressed }) => [s.main,pressed && tap]}>
          <Animated.View style={[s.copy,contentStyle]} accessibilityLiveRegion={playing ? "none" : "polite"}>
            <View style={s.customer}>
              <Label size={19} bold color={cream} style={{flexShrink:1}}>{order.customer_name}</Label>
              <Label size={13} color={honey}>{isolateLtr("#"+order.order_no)}</Label>
            </View>
            <View style={[rtlRow,{gap:4}]}><MapPin size={14} color={mist} />
              <Label color={cream} size={12} style={{flexShrink:1}}>{[order.area || order.province,itemCount(order)].filter(Boolean).join(" · ")}</Label>
            </View>
            <Label size={14} bold color={honey} style={{marginTop:4}}>{state}</Label>
            <Label size={11.5} color={mist}>آخر تحديث {statusTime(order)}</Label>
          </Animated.View>
          <View pointerEvents="none" style={s.artwork}>
            <Svg width="100%" height={108} viewBox="0 0 160 115" style={{position:"absolute"}} fill="none">
              <Road d="M-7 84 C20 96 19 108 53 104 S114 95 128 63 Q140 34 117 21" strokeWidth={1.55}
                strokeDasharray="2.5 4.5" stroke="#f2d99b" strokeLinecap="round" animatedProps={roadMotion} />
              <Circle cx="117" cy="21" r="10" fill="#e5c279" opacity={0.16} />
              <Circle cx="117" cy="21" r="6" stroke="#ead08b" opacity={0.7} />
              <Circle cx="117" cy="21" r="3.3" fill="#ffe29c" />
            </Svg>
            <Animated.View style={truckStyle}><JasmineIcon name="truck" size={104} /></Animated.View>
          </View>
        </Pressable>
        <DeliverySignals key={id} order={order} reply={replies?.[id]} hold={holds[id]} revision={revision}
          mark={marks[id]} now={now} open={enter} pause={press} />
        <View style={s.amounts}>
          <Pressable accessibilityRole="button" onFocus={pause} onPress={enter} onPressIn={press} style={({ pressed }) => [s.numbers,pressed && tap]}>
            <Figure title="إجمالي الطلب" amount={order.total} hidden={hidden} />
            <Figure title="الربح المتوقع" amount={deliveredProfit(order)} hidden={hidden} gold />
          </Pressable>
          <Pressable accessibilityRole="button" onFocus={pause} accessibilityLabel={(call ? "اتصال" : way ? "العنوان" : "الفاتورة") + " · طلب " + order.order_no} onPressIn={press} onPress={() => { if (!guard.allows("face")) return; pause(); if (call || way) contact(id); else bill(id); }} style={({ pressed }) => pressed && tap}>
            <LinearGradient colors={["#fff2ca","#eecc80"]} style={s.action}>
              <Action color={pine} size={16} /><Label bold color={pine}>{call ? "اتصال" : way ? "العنوان" : "الفاتورة"}</Label>
            </LinearGradient>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" onFocus={pause} onPress={enter} onPressIn={press} onLongPress={quick} style={({ pressed }) => [s.items,pressed && tap]}>
          <Animated.View style={[{flex:1,minWidth:0},contentStyle]}>
            <OrderLines order={order} products={products} green compact={density === "compact"} />
          </Animated.View>
          <View style={rtlRow}><Label bold size={12} color={honey}>تفاصيل الطلب</Label><ChevronLeft color={honey} size={15} /></View>
        </Pressable>
      </View>
      {count > 1 && <View style={s.footer}>
        <Figure amount={profit} title="مجموع الربح المتوقع" hidden={hidden} gold />
        <View style={rtlRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="الطلب السابق" onFocus={pause} onPressIn={pause} onPress={() => shift(-1)} style={({ pressed }) => [s.hit,pressed && tap]}><ChevronRight size={18} color={cream} /></Pressable>
          <View style={{alignItems:"center",gap:4}}>
            <Label numeric bold color={cream} size={12}>{index+1} من {count}</Label>
            <View style={[rtlRow,{gap:3}]}>{Array.from({length:dots},(_,i) => <View key={i} style={[s.dot,i === index-first && [s.current,{backgroundColor:honey}]]} />)}</View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="الطلب التالي" onFocus={pause} onPressIn={pause} onPress={() => shift(1)} style={({ pressed }) => [s.hit,pressed && tap]}><ChevronLeft size={18} color={cream} /></Pressable>
          {!reduced && <Clock cycle={id} running={running} playing={playing} toggle={() => { tick(); select({...focus,id,paused:playing}); }} />}
        </View>
      </View>}
    </>}
  </LinearGradient>;
}

const s = StyleSheet.create({
  card: { borderRadius:24,...continuous,overflow:"hidden",marginBottom:10,boxShadow:"0 6px 13px rgba(6,45,33,0.2)" },
  top: { position:"absolute",left:"7%",right:"7%",height:1 },
  heading: { ...rtlRow,paddingRight:15,paddingLeft:4 },
  headButton: { ...rtlRow,minHeight:44,flex:1,gap:6,flexWrap:"wrap",paddingVertical:4 },
  fold: { ...rtlRow,gap:6 },
  seed: { width:6,height:6,borderRadius:3,boxShadow:"0 0 6px rgba(230,196,115,0.8)" },
  count: { minWidth:22,minHeight:22,paddingHorizontal:5,borderRadius:8,alignItems:"center",justifyContent:"center" },
  hit: { width:44,minHeight:44,alignItems:"center",justifyContent:"center" },
  panel: { marginHorizontal:15,borderTopWidth:1,borderColor:line },
  main: { ...rtlRow,paddingTop:6,paddingBottom:5,minHeight:108 },
  copy: { flex:1,minWidth:0 },
  customer: { ...rtlRow,flexWrap:"wrap",columnGap:7 },
  artwork: { width:"39%",height:98,marginLeft:-12,alignItems:"center",justifyContent:"center" },
  amounts: { ...rtlRow,flexWrap:"wrap",gap:7,paddingBottom:8 },
  numbers: { ...rtlRow,flexWrap:"wrap",flex:1,gap:4,minHeight:44,justifyContent:"space-between" },
  action: { ...rtlRow,justifyContent:"center",minHeight:43,minWidth:88,borderRadius:14,gap:5,paddingHorizontal:9 },
  items: { ...rtlRow,alignItems:"flex-start",gap:6,borderTopWidth:1,borderColor:line,paddingVertical:8,minHeight:44 },
  footer: { ...rtlRow,backgroundColor:"rgba(3,29,19,0.33)",borderTopWidth:1,borderColor:line,paddingVertical:5,paddingRight:15,paddingLeft:4,justifyContent:"space-between",flexWrap:"wrap" },
  dot: { height:4,width:4,borderRadius:3,backgroundColor:"#ffffff63" },
  current: { width:14 },
});
