import { Band } from "./FieldKit";
import type { ReplyList } from "@naturecare/ui/src/orderConfirmation";
import { CustomerReply } from "./CustomerReply";
import { RoutePin } from "./RoutePin";
import { departureChecks, routeBlocked, routeRows, suggestStop } from "../domain/route-assistant";
import { parseIdList, parseLenses, parseManual, orderBy } from "../domain/lens";
import { groupByArea } from "../domain/operations34";
import { isShipping } from "../domain/shipping";
import { Express } from "./Express";
// "Today", the captain's most important screen. Read top to bottom it answers, in order:
//   1. How is my day going?      → the day pulse: a ring of today's deliveries, today's fees, what is still open.
//   2. What do I do right now?   → the next order, with everything needed to act on it and one gold action (60/30/10).
//   3. What needs my attention?  → one compact card of action rows (follow-ups, preparation, stock), worst first.
//   4. What comes after?         → a short route of the next orders, then the open counts and the custody.
// When nothing is waiting, the animated NatureCare logo breathes in a calm card instead of an empty screen.
//
// Motion map (development plan §8; every motion settles at once when motion is reduced):
//   - Entrance: the sections rise 10 px and fade in, 55 ms apart, ease-out 280 ms. Once per app session only:
//     returning to the tab is frequent and stays still.
//   - Day ring: the arc draws to today's share in 600 ms (ease-out) on the session's first view and follows later
//     changes from where it was; the delivered count rolls. A finished day pops the check once (spring) in step
//     with a success haptic; the count stays until the check replaces it.
//   - Next order: when it changes (delivered, started), the new order slides in from the left edge, the way "next"
//     enters in Arabic (native RTL push), 240 ms. Its products unfold under a turning chevron.
//   - Icons: the follow-up hourglass turns over once (300 ms) and the preparation bar fills once, with the entrance.
//     A return to the tab keeps the ring, icons, bar and logo still: it happens dozens of times a day.
//   - Press: every tappable surface dips to 97% (90 ms in, 140 ms out, after a 60 ms press delay so a scroll does
//     not dip the cards); contact buttons to 92%.
import { Pull, type Refresh } from "./motion";
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Linking, Modal, Platform, Pressable, ScrollView, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { Landing, landRun } from "@naturecare/ui";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { Button, Icon, Sheet, Motion, RollingNumber, StatusBadge, Text, UiContext, useFit, useLetters, useMotion, useTheme } from "./primitives";
import { widthOf } from "./face";
import { AnimatedLogo } from "./AnimatedLogo";
import { useAnimatedValue } from "./animation";
import { adminPayment, cardAge, collectLabel, followupStatuses, mapLink, money, cashDue, phone, statusLook, walletPaid, whatsapp, type OrderFilter } from "../domain/model";
import { countAr, ORDERS, PIECES, PRODUCTS } from "../domain/arabic";
import { cleanAddress } from "../domain/location";
import { isFreeItem } from "../domain/offers";
import { dayToClose } from "../domain/round-count";
import type { Order, Snapshot, Status } from "../domain/types";

const native = Platform.OS !== "web";
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const workDate = new Intl.DateTimeFormat("ar-SY-u-nu-latn", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Damascus" });
const hourOf = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Damascus" }).format(d));
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Damascus" }).format(d);
const byAge = (a: Order, b: Order) => Date.parse(a.created_at) - Date.parse(b.created_at);
const greeting = (h: number) => (h < 12 ? "صباح الخير" : h < 18 ? "نهارك سعيد" : "مساء الخير");

// The entrance plays once per app session: the first time Today appears, not on every return to the tab.
let introPlayed = false;

/** One section of the entrance: rises 10 px and fades in after `index` × 55 ms. */
function Rise({ index, play, children }: { index: number; play: boolean; children: React.ReactNode }) {
  if (!play) return <>{children}</>;
  return <Landing from={{ y: 10 }} ms={280} delay={index * 55}>{children}</Landing>;
}

/** Press feedback: dips to `depth` in 90 ms and returns in 140 ms (timing, no bounce: a tap carries no momentum). */
function Press({ onPress, depth = 0.97, style, children, disabled, ...a11y }: {
  onPress: () => void;
  depth?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: { expanded?: boolean; disabled?: boolean };
}) {
  const motion = useMotion();
  const v = useAnimatedValue(1);
  const to = (x: number, ms: number) => {
    if (motion) Animated.timing(v, { toValue: x, duration: ms, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
    else v.setValue(1);
  };
  return (
    // A short press delay: a finger that starts a scroll does not dip every card it lands on.
    <Pressable accessibilityRole="button" unstable_pressDelay={60} disabled={disabled} onPressIn={() => to(depth, 90)} onPressOut={() => to(1, 140)} onPress={onPress} {...a11y}>
      <Animated.View style={[style, { transform: [{ scale: v }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Today's deliveries as a ring: draws to its share, follows later changes, pops a check once when the day is done. */
function DayRing({ done, total, size, track, fill, ink, muted, play }: { done: number; total: number; size: number; track: string; fill: string; ink: string; muted: string; play: boolean }) {
  const motion = useMotion();
  const { prefs } = React.useContext(UiContext);
  const ratio = total > 0 ? Math.min(1, done / total) : 0;
  const complete = total > 0 && done >= total;
  // The first appearance in a session draws from empty; a return to the tab starts where the day already is.
  const draw = useAnimatedValue(motion && play ? 0 : ratio);
  const pop = useAnimatedValue(complete ? 1 : 0);
  const celebrated = useRef(complete);
  useEffect(() => {
    if (!motion) {
      draw.setValue(ratio);
      return;
    }
    Animated.timing(draw, { toValue: ratio, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [ratio, motion, draw]);
  useEffect(() => {
    if (!complete) {
      celebrated.current = false;
      pop.setValue(0);
      return;
    }
    if (celebrated.current) {
      pop.setValue(1);
      return;
    }
    celebrated.current = true;
    // The haptic is not motion: it marks the finished day even with reduced motion, in step with the check.
    const success = () => {
      if (prefs.haptics && native) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    };
    if (!motion) {
      pop.setValue(1);
      success();
      return;
    }
    pop.setValue(0);
    let alive = true;
    const wait = Animated.delay(600);
    wait.start(({ finished }) => {
      if (!finished || !alive) return;
      success();
      Animated.spring(pop, { toValue: 1, speed: 14, bounciness: 12, useNativeDriver: native }).start();
    });
    return () => {
      alive = false;
      wait.stop();
    };
  }, [complete, motion, pop, prefs.haptics]);
  const stroke = 9, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ position: "absolute" }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={fill}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [c, 0] })}
          // Arabic progress runs from the top towards the right, so the arc grows counter-clockwise.
          transform={`translate(${size} 0) scale(-1 1) rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {complete ? (
        <>
          {/* The count stays until the check takes its place. */}
          <Animated.View style={{ position: "absolute", alignItems: "center", opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}>
            <Text style={{ fontSize: 26, lineHeight: 30, fontWeight: "700", color: ink, fontVariant: ["tabular-nums"] }}>{done}</Text>
          </Animated.View>
          <Animated.View style={{ opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
            <Icon name="check" size={34} color={fill} />
          </Animated.View>
        </>
      ) : (
        <View style={{ alignItems: "center" }}>
          <RollingNumber value={done} format={(n) => String(n)} style={{ fontSize: 26, lineHeight: 30, fontWeight: "700", color: ink, fontVariant: ["tabular-nums"] }} />
          <Text style={{ fontSize: 11, lineHeight: 16, color: muted }}>{total > 0 ? `من ${total}` : "اليوم"}</Text>
        </View>
      )}
    </View>
  );
}

/** An icon that turns over once when it appears (the follow-up hourglass). */
function FlipOnce({ play, children }: { play: boolean; children: React.ReactNode }) {
  const motion = useMotion();
  const run = motion && play;
  const v = useAnimatedValue(run ? 0 : 1);
  useEffect(() => {
    if (run) Animated.timing(v, { toValue: 1, duration: 300, delay: 200, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [run, v]);
  return <Animated.View style={{ transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>{children}</Animated.View>;
}

/** A bar that fills once from the start edge (the right, in Arabic). */
function FillBar({ percent, color, track, play }: { percent: number; color: string; track: string; play: boolean }) {
  const motion = useMotion();
  const run = motion && play;
  const v = useAnimatedValue(run ? 0 : 1);
  useEffect(() => {
    if (run) Animated.timing(v, { toValue: 1, duration: 600, delay: 300, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [run, v]);
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} style={{ backgroundColor: track, height: 6, borderRadius: 3, overflow: "hidden", flexDirection: "row-reverse" }}>
      <Animated.View style={{ height: 6, borderRadius: 3, backgroundColor: color, width: v.interpolate({ inputRange: [0, 1], outputRange: ["0%", Math.max(0, Math.min(100, percent)) + "%"] }) }} />
    </View>
  );
}

/** The next order's content slides in from the left edge, the way "next" enters in Arabic, when it changes. */
function SwapNext({ id, children }: { id: string; children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(1);
  const last = useRef(id);
  useEffect(() => {
    if (last.current === id) return;
    last.current = id;
    if (!motion) return;
    v.setValue(0);
    const land = () => v.setValue(1);
    const stop = landRun(Animated.timing(v, { toValue: 1, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: native }), land, 240);
    return () => { stop(); land(); };
  }, [id, motion, v]);
  return <Animated.View style={{ gap: 12, opacity: v, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) }] }}>{children}</Animated.View>;
}

export function Dashboard({
  hasCall,dueCall,postponed,hasBlock,renderStop,onRapidChange,areas,provinces,onSale,separateShipping,replies,readonly,
  data,
  remaining,
  preparationTotal,
  hideBalance,
  onOrders,
  onAccount,
  onBasket,
  onOrder,
  onAction,
  onStock,
  followups,
  onFollowups,
  roundClosedAt,
  onRound,
  onRing,
  refresh,
  top,
}: {
  dueCall?:(item:Order)=>boolean;
  postponed?:(item:Order)=>boolean;
  hasCall?:(item:Order)=>boolean;
  hasBlock?:(item:Order)=>boolean;
  renderStop?:(item:Order,joined?:undefined,lead?:boolean)=>React.ReactNode;
  replies?:ReplyList;
  readonly?:boolean;
  areas?:Parameters<typeof groupByArea>[1];
  provinces?:Parameters<typeof groupByArea>[2];
  onSale?:()=>void;
  onRapidChange?:(ids:import("./Express").RapidOrders)=>void;
  separateShipping?:boolean;
  data: Snapshot;
  remaining: number;
  preparationTotal: number;
  hideBalance: boolean;
  onOrders: (status: OrderFilter) => void;
  onAccount: () => void;
  onBasket: () => void;
  onOrder: (o: Order) => void;
  onAction?: (o: Order, to: Status) => void;
  /** Opens the stock tab filtered to what ran out (or ran low). */
  onStock?: (filter: "out" | "low") => void;
  /** 3.4: follow-ups needing the captain today (due calls, postponed deliveries due today, late ones). */
  followups?: { due: number; today: number; late: number; total: number };
  onFollowups?: (filter: "followup" | "postponed") => void;
  /** When his last round ended (null: none known; undefined: not read yet), and the way to closing this one. */
  roundClosedAt?: string | null;
  onRound?: () => void;
  /** The page that checks whether this phone rings for a fast order. */
  onRing?: () => void;
  refresh?: Refresh;
  top?: React.ReactNode;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [play] = useState(() => motion && !introPlayed);
  useEffect(() => {
    introPlayed = true;
  }, []);
  const [itemsOpen, setItemsOpen] = useState(false);
  const turn = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(turn, { toValue: itemsOpen ? 1 : 0, duration: motion ? 200 : 0, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [itemsOpen, motion, turn]);
  const currency = data.settings.currency || "";
  // Private sales have their own section in the orders tab.
  const [manualRoute,setRoute]=useState<boolean>();
  const route=manualRoute??(!!replies&&Object.keys(replies).length>0);
  const [lane,setLane]=useState(0);
  const [chooser,choose]=useState(false);
  const [express,setExpress]=useState(false);
  const [ready,setReady]=useState(false);
  const [pin,setPin]=useState("");
  const [leaving,setLeaving]=useState<{target:string; pin:string; source:string}>();
  const [focus,setFocus]=useState(false);
  const listRef=useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [page,setPage]=useState(0);
  const [area,select]=useState("");
  const work = data.orders.filter((o) => o.order_source !== "captain_sale" && !(separateShipping&&isShipping(o)));
  const assigned = work.filter((o) => o.status === "assigned").sort(byAge);
  const enRoute = work.filter((o) => o.status === "in_delivery").sort(byAge);
  const followup = work.filter((o) => followupStatuses.includes(o.status)).sort(byAge);
  const queue = [...enRoute, ...assigned, ...followup];
  const next = queue[0];
  const nextReply=next&&!isShipping(next)?replies?.[next.id]:undefined;
  const suspended=nextReply?.review||nextReply?.approval==="dispute"||nextReply?.approval==="unknown";
  const after = queue.slice(1, 4);
  const now = new Date();
  const today = dayKey(now);
  const deliveredToday = work.filter((o) => o.status === "delivered" && o.delivered_at && dayKey(new Date(o.delivered_at)) === today);
  const feesToday = deliveredToday.reduce((n, o) => n + Number(o.delivery_fee || 0), 0);
  // Keep the entire rolling amount together. The column has a fixed
  // allocation independent of this row, so moving the row cannot oscillate.
  const { width: windowWidth } = useWindowDimensions();
  const scale = useLetters(), fit = useFit();
  const nextAmount = !next ? "" : suspended ? "موقوف" : hideBalance ? "••••" : money(adminPayment(next) ? next.total : cashDue(next), currency);
  const { prefs: dayPrefs } = React.useContext(UiContext);
  const stops=React.useMemo(()=>{
    if(!route)return [];
    const open=data.orders.filter(o=>o.order_source!=="captain_sale"&&!isShipping(o));
    const rank=(o:Order)=>o.status==="in_delivery"?0:o.status==="assigned"?1:2;
    const pending=open.filter(o=>rank(o)<2||followupStatuses.includes(o.status)).sort((a,b)=>rank(a)-rank(b)||byAge(a,b));
    return orderBy(groupByArea(pending,areas,provinces),g=>g.key,parseIdList(dayPrefs.areaOrder));
  },[route,data.orders,areas,provinces,dayPrefs.areaOrder]);
  const manual = React.useMemo(() => {
    const lenses = parseLenses(dayPrefs.lenses), lists = parseManual(dayPrefs.manualOrders);
    const ids = (["in_delivery", "assigned"] as const).flatMap(k => lenses[k].sort === "manual" ? lists[k] ?? [] : []);
    return new Map(ids.map((id, i) => [id, i]));
  }, [dayPrefs.lenses, dayPrefs.manualOrders]);
  const selected = stops.find(g => g.key === area);
  const groups = selected ? [selected] : stops;
  const signals = {replies, dueCall, hasBlock, postponed};
  const proposed = suggestStop(groups, signals, now.getTime(), manual, pin);
  const pinned = proposed?.order.id === pin ? pin : "";
  const [stable, setStable] = useState<{ids:string[]; scope:string; lead?:string}>();
  const scope = JSON.stringify([today, data.captain.id, selected?.key, dayPrefs.areaOrder, dayPrefs.manualOrders, dayPrefs.lenses, pinned]);
  const previous = stable?.scope === scope ? stable : undefined;
  const oldLead = previous?.lead && groups.find(g=>g.orders.some(o=>o.id===previous.lead));
  const lead = (oldLead ? suggestStop([oldLead], signals, now.getTime(), manual, previous?.lead) : undefined) ?? proposed;
  const candidates = routeRows(groups, previous?.ids ?? [...manual.keys()], lead?.order.id);
  const currentArea = selected ?? stops.find(g => g.key === lead?.area) ?? stops[0];
  const checks = departureChecks(currentArea?.orders ?? [], signals);
  const ids = candidates.map(o=>o.id);
  const leadId = lead?.order.id;
  // A fresh reply updates a card in place. Reset only for an intentional switch,
  // a completed stop, or an intervention that makes the current stop ineligible.
  const [session,setSession] = useState(today+data.captain.id);
  if (route && (!previous || previous.lead !== leadId || ids.length !== previous.ids.length ||
      ids.some((id,i)=>id!==previous.ids[i]))) setStable({scope, ids, lead:leadId});
  if (!pinned && pin) setPin("");
  if (area && !selected) select("");
  if (focus && !checks.length) setFocus(false);
  if (session!==today+data.captain.id) { setSession(today+data.captain.id); setPin(""); }
  const switchRegion = (target: string, nextPin = "") => {
    setPage(0); select(target); setPin(nextPin); setLane(0); setFocus(false);
    setLeaving(undefined); choose(false);
    listRef.current?.scrollTo({y:0,animated:motion});
  };
  const goTo = (target:string, nextPin = "") => {
    if (currentArea && target !== currentArea.key && (target || selected) && checks.length) {
      choose(false);
      setLeaving({target, pin:nextPin, source:currentArea.key});
    } else switchRegion(target, nextPin);
  };
  const togglePin = (order: Order) => {
    if (pinned===order.id) return switchRegion(area);
    const region=stops.find(g=>g.orders.some(o=>o.id===order.id));
    if (region) goTo(region.key,order.id);
  };
  const lanes=[focus ? checks.map(c=>c.order) : candidates,
    candidates.filter(o=>hasCall?.(o)||followupStatuses.includes(o.status)),
    candidates.filter(o=>routeBlocked(o,signals))];
  const routeOrders=lanes[lane];
  const offset=Math.min(page,Math.max(0,Math.ceil(routeOrders.length/6)-1))*6;
  const fieldMode=route&&!!renderStop&&stops.length>0;
  const [feeWidth, setFeeWidth] = useState(0);
  const amountWidth = (hideBalance ? 48 : widthOf(money(feesToday, currency)) * 14 + 4) * scale;
  const fullFeeRow = feeWidth < Math.max(amountWidth, 110 * scale);
  const feeRow = (
    <View style={[s.row, { flexWrap: "wrap", columnGap: 6, rowGap: 2 }]}>
      <View style={[s.row, { gap: 6, flexShrink: 0 }]}>
        <Icon name="cash" size={16} color={colors.accent} />
        <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 20 }}>أجورك اليوم</Text>
      </View>
      {hideBalance ? <Text style={{ fontWeight: "700", fontSize: 14 }}>••••</Text> :
        <RollingNumber testID="today-fees" value={feesToday} format={(n) => money(n, currency)}
          style={{ flexShrink: 0, fontWeight: "700", fontSize: 14, lineHeight: 22, fontVariant: ["tabular-nums"] }} />}
    </View>
  );
  // Today's workload: what was delivered today and what is still open for delivery (follow-ups wait on the customer).
  const dayTotal = deliveredToday.length + enRoute.length + assigned.length;
  const collectedToday = deliveredToday.reduce((sum, o) => sum + cashDue(o), 0);
  const prepare = enRoute.length > 0 && remaining > 0;
  const completion = preparationTotal ? Math.round((1 - remaining / preparationTotal) * 100) : 0;
  const low = Number(data.settings.low_stock || 3);
  // What is free to sell, split into out of stock and running low (reference v1.7, section 6).
  const free = (i: (typeof data.stock)[number]) => Math.max(0, Number(i.qty) - Number(i.reserved || 0));
  const out = data.stock.filter((i) => free(i) <= 0),
    lowStock = data.stock.filter((i) => free(i) > 0 && free(i) <= low),
    short = [...out, ...lowStock];
  const follow = followups && followups.due + followups.today + followups.late > 0 ? followups : null;
  const urgentFollow = !!follow && (follow.due > 0 || follow.late > 0);
  const actionCount = (follow ? 1 : 0) + (prepare ? 1 : 0) + (short.length ? 1 : 0);
  const needsAction = actionCount > 0;
  // His day is done: what is left is his own, to count his cash and close his round (owner, 29 December 2026).
  const toClose = onRound && roundClosedAt !== undefined ? dayToClose(work, roundClosedAt) : 0;
  const counts = [
    { status: "assigned", label: "جديد", count: assigned.length, icon: "inbox" },
    { status: "in_delivery", label: "قيد التوصيل", count: enRoute.length, icon: "motorcycle" },
    { status: "followup", label: "للمتابعة", count: followup.length, icon: "phoneoff" },
  ] as const;
  const open = (url: string | null) => url && void Linking.openURL(url).catch(() => {});
  const firstName = (data.captain.name || "").trim().split(/\s+/)[0] || "";
  const items = next?.order_items || [];
  const pieces = items.reduce((n, i) => n + Number(i.qty || 0), 0);
  const dayLine = dayTotal === 0
    ? "لا طلبات اليوم بعد"
    : deliveredToday.length >= dayTotal
      ? "أنهيت كل طلبات اليوم"
      : `بقي ${countAr(dayTotal - deliveredToday.length, ORDERS)} لليوم`;
  const chevron = <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={16} color={colors.muted} /></View>;
  let section = 0;
  return (
    <Pull refresh={refresh}>
    <ScrollView ref={listRef} contentContainerStyle={[s.content,fieldMode&&{paddingTop:2,paddingHorizontal:12,gap:9}]} testID="dashboard-screen">
      {!fieldMode&&<>
      <Rise index={section++} play={play}>
        <View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
          <View style={{flex:1,minWidth:120}}>
            <Text accessibilityRole="header" style={s.pageTitle}>اليوم</Text>
            <Text style={[s.muted,{fontSize:12}]}>{greeting(hourOf(now))}{firstName?"، "+firstName:""} · {workDate.format(now)}</Text>
          </View>
          {!!onSale && <Pressable accessibilityRole="button" accessibilityLabel="بيع خاص من اليوم" onPress={onSale} style={s.iconButton}><Icon name="plus" size={19}/></Pressable>}
          {!!renderStop&&queue.length>0&&<Pressable testID="today-route" accessibilityRole="button" accessibilityState={{selected:fieldMode}}
            style={[s.row,{borderRadius:15,gap:5,backgroundColor:fieldMode?colors.action:colors.soft,minHeight:46,paddingHorizontal:12}]}
            onPress={()=>setRoute(!route)}>
            <Icon name="pin" size={17} color={fieldMode?"#fff":colors.primary}/>
            <Text style={{fontWeight:"700",color:fieldMode?"#fff":colors.primary}}>{fieldMode?"الملخّص":"جولتي"}</Text>
          </Pressable>}
        </View>
      </Rise>
      {top}
      </>}
      {fieldMode&&<>
        <Pressable accessibilityRole="button" accessibilityLabel="ملخّص اليوم" testID="today-route" onPress={()=>setRoute(false)}>
          <Band style={{paddingHorizontal:12,paddingVertical:10,gap:8}}>
            <View style={[s.row,{justifyContent:"space-between"}]}>
              <Text style={{color:"#fff",fontWeight:"700",fontSize:14}}>{firstName?greeting(hourOf(now))+"، "+firstName:"جولة اليوم"}</Text>
              <View style={[s.row,{gap:4}]}><Text style={{color:colors.headerText,fontSize:13}}>ملخّص اليوم</Text><Icon name="leftArrow" color={colors.accent} size={15}/></View>
            </View>
            <View style={[s.row,{gap:0,borderTopWidth:1,borderColor:"#ffffff33",paddingTop:8}]}>
            {["تمّ التسليم","أجور اليوم","تحصيل اليوم"].map((label,i)=><View key={label} style={{flex:1,alignItems:"center",borderRightWidth:i?1:0,borderRightColor:"#ffffff40"}}>
              <Text style={{fontSize:12,color:"#fff"}}>{label}</Text>
              <Text adjustsFontSizeToFit minimumFontScale={.72} numberOfLines={1} style={{fontWeight:"700",fontSize:i===0||hideBalance?16:fit(money(i===1?feesToday:collectedToday,currency),(Math.min(windowWidth,760)-48)/3-6,16),color:"#fff"}}>{i===0?deliveredToday.length+" من "+dayTotal:hideBalance?"••••":<>{money(i===1?feesToday:collectedToday,"")}<Text style={{color:"#fff",fontSize:11,fontWeight:"400"}}>{"\u00a0"+currency}</Text></>}</Text>
              {!i&&<View style={{width:"64%",height:4,backgroundColor:"#ffffff36",borderRadius:3,alignItems:"flex-end"}}>
                <View style={{height:4,borderRadius:3,width:dayTotal?(deliveredToday.length/dayTotal*100+"%") as `${number}%`:"0%",backgroundColor:colors.accent}}/>
              </View>}
            </View>)}
            </View>
          </Band>
        </Pressable>
        <View style={[s.row,{gap:6}]}>
          {([["pin",selected?.area||"كل المناطق",()=>choose(!chooser)],["cart","تجهيز",onBasket],["motorcycle",ready?"السريع مفعّل":"السريع متوقف",()=>setExpress(true)]] as const).map(([icon,label,action],i)=>
            <Pressable key={icon} accessibilityRole="button" accessibilityLabel={i===1?"تجهيز "+remaining:label} accessibilityState={{expanded:i===0?chooser:i===2?express:undefined}} onPress={action}
              style={[s.row,{flex:i?1:1.17,minHeight:48,gap:5,justifyContent:"center",backgroundColor:(i===0&&chooser||i===2&&express)?colors.soft:colors.card,borderColor:colors.border,borderWidth:1,borderRadius:14}]}>
              {(i!==2||!ready)&&<Icon name={icon} size={16}/>}<Text numberOfLines={2} style={{fontSize:13,fontWeight:"700",flexShrink:1,color:i===2&&ready?colors.green:colors.primary}}>{label}</Text>
              {i===1&&<Text style={{color:colors.primary,backgroundColor:colors.soft,paddingHorizontal:5,borderRadius:8,fontSize:12,fontWeight:"700"}}>{remaining}</Text>}
              {i===0&&<Icon name="chev" size={13}/>}
            </Pressable>)}
        </View>
      </>}
      <Express onRing={onRing} onRapidChange={onRapidChange} onReadyChange={setReady} onRouteClose={()=>setExpress(false)} routeOpen={fieldMode?express:undefined} mode="home" disabled={readonly} orders={data.orders} hideBalance={hideBalance} refresh={refresh?.onRefresh} open={id=>{const order=data.orders.find(o=>o.id===id);if(order)onOrder(order);else refresh?.onRefresh();}}/>

      {fieldMode?<View style={{gap:8}}>
        {chooser&&<Modal visible transparent onRequestClose={()=>choose(false)}>
          <Sheet edge title="مناطق الجولة" onClose={()=>choose(false)}>
            {proposed&&<View style={[s.notice,{gap:6}]}>
              <Text style={{fontWeight:"700",color:colors.primary}}>اقتراح الجولة · {proposed.why}</Text>
              <Text>{proposed.order.customer_name} · #{proposed.order.order_no} · {stops.find(g=>g.key===proposed.area)?.area}</Text>
              <Button outline icon="pin" label={pinned?"إلغاء التثبيت":"تثبيت المحطة مؤقتاً"} onPress={()=>togglePin(proposed.order)}/>
            </View>}
            <Text style={s.muted}>حسب ترتيبك في الطلبات. التثبيت لهذه الجولة فقط.</Text>
            {[{key:"",area:"كل المناطق",orders:stops.flatMap(g=>g.orders),province:null,showProvince:false},...stops].map(g=>{
              const current=(selected?.key??"")===g.key;
              return <Pressable key={g.key} accessibilityRole="button" accessibilityState={{selected:current}} onPress={()=>current?choose(false):goTo(g.key)}
                style={({pressed})=>[s.row,{minHeight:50,gap:8,paddingHorizontal:12,borderRadius:14,opacity:pressed?.7:1,backgroundColor:current?colors.soft:colors.card}]}>
                <Icon name={current?"checkc":"pin"} size={19}/>
                <Text style={{color:colors.primary,fontWeight:"700",flex:1}}>{g.area}{g.showProvince?" · "+g.province:""}</Text>
                <Text style={s.muted}>{countAr(g.orders.length,ORDERS)}</Text>
              </Pressable>;
            })}
          </Sheet>
        </Modal>}
        {leaving&&<Modal visible transparent onRequestClose={()=>setLeaving(undefined)}>
          <Sheet edge title={"قبل مغادرة "+(currentArea?.area??"المنطقة")} onClose={()=>setLeaving(undefined)}
            footer={<Button label={leaving.target?"متابعة إلى "+(stops.find(g=>g.key===leaving.target)?.area??"المناطق"):"عرض كل المناطق"} outline
              onPress={()=>switchRegion(leaving.target,leaving.pin)}/>}>
            {leaving.source===currentArea?.key&&checks.length?<><Text style={s.muted}>تبقّى {countAr(currentArea.orders.length,ORDERS)} في المنطقة. راجع هذه الطلبات قبل الانتقال.</Text>
            {checks.map(({order,confirmed,call,at,blocked})=>
              <View key={order.id} style={[s.notice,{gap:3}]}>
                <Text style={{fontWeight:"700"}}>{order.customer_name} · #{order.order_no}</Text>
                {confirmed&&<Text style={{color:colors.green}}>أكّد الزبون{at?" · "+cardAge(at):""}</Text>}
                {call&&<Text style={{color:colors.warning}}>حان موعد الاتصال</Text>}
                {blocked&&<Text style={{color:colors.red}}>راجع العائق قبل المتابعة</Text>}
              </View>)}
              <Button label={"مراجعة الطلبات · "+checks.length} onPress={()=>{switchRegion(currentArea.key,pinned);setFocus(true);}}/>
            </>:<Text>تحدّثت الجولة. لم يتبقّ طلب للمراجعة هنا.</Text>}
          </Sheet>
        </Modal>}
        {focus&&<Button outline label="إنهاء مراجعة المنطقة" onPress={()=>setFocus(false)}/>}
        <View style={[s.row,{gap:7,marginTop:-6,marginBottom:0,paddingHorizontal:3}]}>
          {["الجولة","اتصالات","عوائق"].map((title,i)=>{
            const active=lane===i, attention=i===2&&!!lanes[i].length;
            return <Pressable key={title} accessibilityRole="button" accessibilityLabel={title}
              accessibilityState={{selected:active}} accessibilityValue={{text:String(lanes[i].length)}}
              onPress={()=>{setLane(i);setPage(0);setFocus(false)}}
              style={({pressed})=>[s.row,{minHeight:48,gap:5,flex:1,justifyContent:"center",opacity:pressed?.72:1,
                borderBottomColor:active?colors.primary:"transparent",borderBottomWidth:3,borderRadius:2}]}>
              <Text style={{fontWeight:"700",fontSize:13.5,color:active?colors.primary:colors.muted,flexShrink:1}}>{title}</Text>
              <Text style={{fontSize:12,fontWeight:"700",backgroundColor:active?colors.action:attention?colors.dangerFill:colors.soft,
                color:active?"#fff":attention?colors.red:colors.primary,borderRadius:8,paddingHorizontal:5}}>{lanes[i].length}</Text>
            </Pressable>;
          })}
        </View>
        {!routeOrders.length&&<View style={[s.card,{alignItems:"center",gap:9,paddingVertical:24}]}>
          <Icon name="checkc" size={28} color={colors.green}/>
          <Text style={{fontWeight:"700"}}>{lane===2?"لا عوائق حالياً":lane===1?"لا اتصالات بانتظارك":"لا طلبات هنا حالياً"}</Text>
          {lane!==0&&<Button outline label="العودة للجولة" onPress={()=>{setLane(0);setPage(0);setFocus(false)}}/>}
        </View>}
        <RoutePin.Provider value={{id:pinned,toggle:togglePin,reason:proposed?.order.id===leadId?proposed?.why:undefined}}>
          <Motion identity={JSON.stringify([area,lane,offset,focus,pinned])} fill={false} kind="forward">
            <View style={{gap:8}}>
              {routeOrders.slice(offset,offset+6).map(order=><React.Fragment key={order.id}>{renderStop(order,undefined,!lane&&!focus&&order.id===leadId)}</React.Fragment>)}
            </View>
          </Motion>
        </RoutePin.Provider>
        {routeOrders.length>6&&<View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
          <Button outline label="السابقة" disabled={!offset} onPress={()=>setPage(offset/6-1)}/>
          <Text>{offset+1} – {Math.min(offset+6,routeOrders.length)}</Text>
          <Button outline label="التالية" disabled={offset+6>=routeOrders.length} onPress={()=>setPage(offset/6+1)}/>
        </View>}
        {top}
        <Button label="ملخّص اليوم" outline icon="chart" onPress={()=>setRoute(false)}/>
        {onSale&&<Button label="بيع خاص من اليوم" outline icon="plus" onPress={onSale}/>}
      </View>:<>
      {/* 1. The day pulse. A tap opens what was delivered today. */}
      <Rise index={section++} play={play}>
        <Press
          testID="today-pulse"
          accessibilityLabel={`سُلّمت اليوم ${deliveredToday.length} من ${dayTotal}، ${dayLine}${feesToday > 0 && !hideBalance ? "، أجورك اليوم " + money(feesToday, currency) : ""}. افتح طلبات قيد التوصيل`}
          // The pulse leads to the work still to do (owner, 2 December 2026), not to what is already delivered.
          onPress={() => onOrders("in_delivery")}
          style={[s.card, { gap: 6, padding: 14 }]}
        >
          <View style={[s.row, { gap: 14 }]}>
            {/* The track is drawn in the border colour so an empty ring (0 of N) still reads as a ring. */}
            <DayRing play={play} done={deliveredToday.length} total={dayTotal} size={68} track={colors.rule} fill={colors.green} ink={colors.text} muted={colors.muted} />
            <View onLayout={(e) => setFeeWidth(e.nativeEvent.layout.width)} style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 20 }}>نبض يومك</Text>
              <Text style={{ fontWeight: "700", fontSize: 17, lineHeight: 26 }} numberOfLines={2}>{dayLine}</Text>
              {!fullFeeRow && feeRow}
            </View>
            {chevron}
          </View>
          {fullFeeRow && feeRow}
        </Press>
      </Rise>

      {toClose > 0 && (
        <Rise index={section++} play={play}>
          <View testID="today-round" style={[s.card, { gap: 10, padding: 14 }]}>
            <View style={[s.row, { gap: 12 }]}>
              <View style={{ width: 46, height: 46, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}><Icon name="lock" size={22} color={colors.primary} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontWeight: "700", fontSize: 17, lineHeight: 26 }}>بقي أن تغلق جولتك</Text>
                <Text style={[s.muted, { fontSize: 14 }]}>سلّمت {countAr(toClose, ORDERS)} اليوم. راجع كشفك وعدّ نقدك.</Text>
              </View>
            </View>
            <Button testID="today-close-round" label="أغلق جولتك" onPress={() => onRound?.()} />
          </View>
        </Rise>
      )}

      {/* 2. The next order: everything needed to act on it, and the screen's one gold action. */}
      {next ? (
        <Rise index={section++} play={play}>
          <LinearGradient testID="today-next" colors={[colors.navy, colors.dark ? colors.action : colors.primary]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={{ borderRadius: 24, padding: 13, gap: 8 }}>
            <SwapNext id={next.id}>
              <View style={[s.row, { justifyContent: "space-between" }]}>
                <Text style={{ color: colors.headerText, fontSize: 13, lineHeight: 21 }}>
                  {queue.length > 1 ? `الطلب التالي · 1 من ${queue.length}` : "طلبك الحالي"}
                </Text>
                <View style={[s.row, { backgroundColor: "rgba(255,255,255,.14)", borderRadius: 11, paddingHorizontal: 9, minHeight: 24, gap: 4 }]}>
                  <Icon name={statusLook(next).icon} size={14} color="#FFFAF0" />
                  <Text style={{ color: "#FFFAF0", fontSize: 12, lineHeight: 20, fontWeight: "700" }}>{statusLook(next).label}</Text>
                </View>
              </View>
              {/* Who, where and how much on one row: the amount beside its label, not across the card from it. */}
              <View style={[s.row, { gap: 12, alignItems: "flex-start" }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={`افتح الطلب ${next.order_no}`} onPress={() => onOrder(next)} style={{ gap: 4, flex: 1, minWidth: 0 }}>
                  <Text style={{ color: "#FFFAF0", fontSize: 21, lineHeight: 31, fontWeight: "700" }} numberOfLines={2}>
                    {next.customer_name}
                  </Text>
                  {!!(cleanAddress(next.customer_address) || next.governorate) && (
                    <View style={[s.row, { gap: 6, alignItems: "flex-start" }]}>
                      <Icon name="pin" size={15} color={colors.accent} />
                      <Text style={{ color: colors.headerText, flex: 1 }} numberOfLines={2}>
                        {cleanAddress(next.customer_address) || next.governorate}
                      </Text>
                    </View>
                  )}
                </Pressable>
                <View style={{ alignItems: "flex-start", flexShrink: 0, maxWidth: "50%", gap: 0 }}>
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: "#FFFAF0", fontSize: fit(nextAmount, (Math.min(windowWidth, 760) - 24 - 26) / 2, 22), lineHeight: 32, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{nextAmount}</Text>
                  <Text style={{ color: colors.headerText, fontSize: 12, lineHeight: 20 }}>{walletPaid(next) ? "مدفوع من الرصيد" : collectLabel(next, true)}</Text>
                  <Text style={{ color: colors.headerText, fontSize: 12, lineHeight: 18 }}>#{next.order_no}</Text>
                </View>
              </View>
              {nextReply&&<CustomerReply order={next.id} reply={nextReply} disabled={readonly} detail
                info={{number:next.order_no,total:next.total,paid:next.payment_status==="paid",currency,order:next,area:areas?.find(a=>a.id===next.area_id)?.name}}/>}
              {!!next.note && (
                <View style={[s.row, { backgroundColor: "rgba(255,255,255,.1)", borderRadius: 12, padding: 8, alignItems: "flex-start" }]}>
                  <Icon name="note" size={16} color={colors.accent} />
                  <Text style={{ color: "#F3DFB0", fontSize: 13, lineHeight: 21, flex: 1 }} numberOfLines={2}>
                    {next.note}
                  </Text>
                </View>
              )}
              {items.length > 0 && (
                // Secondary detail, folded by default: what to hand over.
                <View style={{ borderRadius: 14, backgroundColor: "rgba(255,255,255,.08)" }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${countAr(pieces, PIECES)} في الطلب، ${itemsOpen ? "إخفاء" : "عرض"} المنتجات`}
                    accessibilityState={{ expanded: itemsOpen }}
                    onPress={() => setItemsOpen(!itemsOpen)}
                    style={[s.row, { minHeight: 44, paddingHorizontal: 12, gap: 8 }]}
                  >
                    <Icon name="box" size={16} color="#FFFAF0" />
                    <Text style={{ color: "#FFFAF0", fontSize: 13, fontWeight: "700", flex: 1 }}>
                      {countAr(pieces, PIECES)} · {countAr(items.length, PRODUCTS)}
                    </Text>
                    <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
                      <Icon name="chev" size={16} color="#FFFAF0" />
                    </Animated.View>
                  </Pressable>
                  {itemsOpen && (
                    <View style={{ paddingHorizontal: 12, paddingBottom: 10, gap: 4 }}>
                      {items.map((i) => (
                        <View key={i.id} style={[s.row, { justifyContent: "space-between", gap: 8 }]}>
                          <Text style={{ color: colors.headerText, fontSize: 13, flex: 1 }} numberOfLines={1}>{i.products.name}{isFreeItem(i) ? " · هدية" : ""}</Text>
                          <Text style={{ color: "#FFFAF0", fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] }}>×{i.qty}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              )}
              <View style={s.row}>
                {[
                  { label: "اتصال", icon: "phone", url: "tel:" + phone(next.customer_phone, "") },
                  { label: "واتساب", icon: "wa", url: whatsapp(next, data.captain.name, data.settings.business_name || "", currency, data.settings.phone_country || "") },
                  { label: "الخريطة", icon: "pin", url: mapLink(next) },
                ].map((c) => (
                  <View key={c.label} style={{ flex: 1 }}>
                    <Press
                      accessibilityLabel={c.label + " — " + next.customer_name}
                      disabled={!c.url}
                      depth={0.92}
                      onPress={() => open(c.url)}
                      // A visible edge (3:1 against the dark card), not only a faint fill.
                      style={[s.row, { minHeight: 48, borderRadius: 14, justifyContent: "center", gap: 6, backgroundColor: "rgba(255,255,255,.12)", borderWidth: 1, borderColor: "rgba(255,255,255,.42)", opacity: c.url ? 1 : 0.4 }]}
                    >
                      <Icon name={c.icon} size={18} color="#FFFAF0" />
                      <Text style={{ color: "#FFFAF0", fontSize: 13, fontWeight: "700" }}>{c.label}</Text>
                    </Press>
                  </View>
                ))}
              </View>
              {onAction && !suspended && (
                <Button
                  accent
                  icon={next.status === "in_delivery" ? "checkc" : "motorcycle"}
                  label={next.status === "in_delivery" ? "تم التسليم" : "ابدأ التوصيل"}
                  testID="today-primary"
                  onPress={() => onAction(next, next.status === "in_delivery" ? "delivered" : "in_delivery")}
                />
              )}
            </SwapNext>
          </LinearGradient>
        </Rise>
      ) : needsAction || toClose > 0 ? null : (
        <Rise index={section++} play={play}>
          <View testID="today-calm-card" style={[s.card, { alignItems: "center", gap: 6, paddingVertical: 22 }]}>
            <AnimatedLogo size={64} testID="today-logo" active={play} />
            <Text style={{ fontWeight: "700", fontSize: 17 }}>شغلك مرتب</Text>
            <Text style={[s.muted, { textAlign: "center" }]}>لا طلبات تحتاج إجراءً الآن. ستصلك الطلبات الجديدة هنا فور إسنادها.</Text>
          </View>
        </Rise>
      )}

      </>}
      {/* 3. What needs the captain, worst first, as rows of one card. */}
      {needsAction && (
        <Rise index={section++} play={play}>
          <View style={{ gap: 8 }}>
            <View style={[s.row, { gap: 8 }]}>
              <Text style={s.heading}>يحتاج تصرفك</Text>
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: urgentFollow || out.length ? colors.dangerFill : colors.warningFill, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: urgentFollow || out.length ? colors.red : colors.warning, fontSize: 12, lineHeight: 18, fontWeight: "700" }}>{actionCount}</Text>
              </View>
            </View>
            <View style={[s.card, { padding: 0, overflow: "hidden" }]}>
              {follow && (
                // The late before the coming: overdue and due first, then today's postponed deliveries.
                <Press
                  testID="today-followups"
                  accessibilityLabel={`${countAr(follow.total, ORDERS)} ${follow.total === 1 ? "يحتاج" : "تحتاج"} متابعتك اليوم، افتح المتابعة`}
                  depth={0.985}
                  onPress={() => onFollowups?.(follow.due || follow.late ? "followup" : "postponed")}
                  style={[s.row, { gap: 12, padding: 14, alignItems: "flex-start" }]}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: urgentFollow ? colors.dangerFill : colors.soft, alignItems: "center", justifyContent: "center" }}>
                    <FlipOnce play={play}><Icon name="hourglass" size={20} color={urgentFollow ? colors.red : colors.primary} /></FlipOnce>
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                    <Text style={{ fontWeight: "700" }}>{countAr(follow.total, ORDERS)} {follow.total === 1 ? "يحتاج" : "تحتاج"} متابعتك اليوم</Text>
                    <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
                      {follow.due > 0 && <StatusBadge label={follow.due + " اتصال مستحق"} tone="danger" />}
                      {follow.late > 0 && <StatusBadge label={follow.late + " حان موعدها"} tone="danger" />}
                      {follow.today > 0 && <StatusBadge label={follow.today + " توصيل اليوم"} tone="info" />}
                    </View>
                  </View>
                  {chevron}
                </Press>
              )}
              {follow && (prepare || short.length > 0) && <View style={{ height: 1, backgroundColor: colors.hair, marginHorizontal: 14 }} />}
              {prepare && (
                <Press accessibilityLabel={`جهّز منتجات الطلبات، ${completion}٪ جاهزة. افتح سلة التجهيز`} depth={0.985} onPress={onBasket} style={[s.row, { gap: 12, padding: 14, alignItems: "flex-start" }]}>
                  <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="box" size={20} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                    <View style={[s.row, { justifyContent: "space-between" }]}>
                      <Text style={{ fontWeight: "700", flex: 1 }}>جهّز منتجات الطلبات</Text>
                      <Text style={{ fontWeight: "700", color: colors.primary, fontVariant: ["tabular-nums"] }}>{completion}%</Text>
                    </View>
                    <Text style={[s.muted, { fontSize: 13 }]}>منتجات {countAr(enRoute.length, ORDERS)} قيد التوصيل</Text>
                    <FillBar percent={completion} color={colors.accent} track={colors.soft} play={play} />
                  </View>
                  {chevron}
                </Press>
              )}
              {prepare && short.length > 0 && <View style={{ height: 1, backgroundColor: colors.hair, marginHorizontal: 14 }} />}
              {short.length > 0 && (
                // Out of stock and low are told apart, each item with what is free to sell; a tap opens the stock tab
                // filtered to them.
                <Press
                  testID="today-stock-alert"
                  accessibilityLabel={[out.length ? "نفد " + countAr(out.length, PRODUCTS) : "", lowStock.length ? "منخفض " + countAr(lowStock.length, PRODUCTS) : ""].filter(Boolean).join("، ") + "، افتح المخزون"}
                  depth={0.985}
                  onPress={() => onStock?.(out.length ? "out" : "low")}
                  style={[s.row, { gap: 12, padding: 14, alignItems: "flex-start" }]}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: out.length ? colors.dangerFill : colors.warningFill, alignItems: "center", justifyContent: "center" }}>
                    <Icon name="store" size={20} color={out.length ? colors.red : colors.warning} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                    <Text style={{ fontWeight: "700" }}>{out.length ? "منتجات نفدت من مستودعك" : "منتجات قاربت على النفاد"}</Text>
                    <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
                      {out.length > 0 && <StatusBadge label={"نفد · " + countAr(out.length, PRODUCTS)} tone="danger" />}
                      {lowStock.length > 0 && <StatusBadge label={"منخفض · " + countAr(lowStock.length, PRODUCTS)} tone="warning" />}
                    </View>
                    {short.slice(0, 3).map((i) => (
                      <View key={i.product_id || i.products.name} style={[s.row, { justifyContent: "space-between", gap: 8 }]}>
                        <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, fontSize: 14 }}>{i.products.name}</Text>
                        <Text style={{ fontWeight: "700", fontSize: 14, color: free(i) <= 0 ? colors.red : colors.warning, fontVariant: ["tabular-nums"] }}>
                          {free(i) <= 0 ? "نفد" : "متاح " + free(i)}
                        </Text>
                      </View>
                    ))}
                    {short.length > 3 && <Text style={[s.muted, { fontSize: 13 }]}>و{short.length - 3} غيرها</Text>}
                  </View>
                  {chevron}
                </Press>
              )}
            </View>
          </View>
        </Rise>
      )}
      {!next && needsAction && (
        // With something to do, the calm message steps back to one line after it.
        <View testID="today-calm" style={[s.row, { gap: 8, paddingHorizontal: 4 }]}>
          <Icon name="checkc" size={18} color={colors.green} />
          <Text style={s.muted}>لا طلبات توصيل تنتظرك الآن.</Text>
        </View>
      )}

      {/* 4. The route after the next order: a short timeline, nearest first. */}
      {!fieldMode&&after.length > 0 && (
        <Rise index={section++} play={play}>
          <View style={{ gap: 8 }}>
            <View style={[s.row, { justifyContent: "space-between" }]}>
              <Text style={s.heading}>التالي بعده</Text>
              {queue.length > 4 && (
                <Pressable accessibilityRole="button" accessibilityLabel={`كل الطلبات المفتوحة، ${queue.length}`} hitSlop={10} onPress={() => onOrders("in_delivery")}>
                  <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>الكل ({queue.length})</Text>
                </Pressable>
              )}
            </View>
            <View style={[s.card, { paddingVertical: 6, paddingHorizontal: 14 }]}>
              {after.map((o, n) => (
                <Press
                  key={o.id}
                  accessibilityLabel={`الطلب ${o.order_no}، ${o.customer_name}، ${statusLook(o).label}، ${money(cashDue(o), currency)}`}
                  depth={0.985}
                  onPress={() => onOrder(o)}
                  style={[s.row, { gap: 12, paddingVertical: 10 }]}
                >
                  {/* The route: a dot per stop, joined by a line to the next one. */}
                  <View style={{ width: 14, alignSelf: "stretch", alignItems: "center" }}>
                    {n > 0 && <View style={{ position: "absolute", top: -10, height: "50%", width: 2, backgroundColor: colors.rule }} />}
                    {n < after.length - 1 && <View style={{ position: "absolute", bottom: -10, height: "50%", width: 2, backgroundColor: colors.rule }} />}
                    <View style={{ marginTop: "auto", marginBottom: "auto", width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.paper }} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ fontWeight: "700" }} numberOfLines={1}>{o.customer_name}</Text>
                    <Text style={[s.muted, { fontSize: 13 }]} numberOfLines={1}>
                      #{o.order_no} · {o.customer_address || o.governorate || statusLook(o).label}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-start", gap: 2 }}>
                    <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{adminPayment(o) ? collectLabel(o, true) : walletPaid(o) ? "مدفوع" : money(cashDue(o), currency)}</Text>
                    <Text style={{ fontSize: 12, lineHeight: 18, color: colors.muted }}>{statusLook(o).label}</Text>
                  </View>
                </Press>
              ))}
            </View>
          </View>
        </Rise>
      )}

      {/* Open work by state. What was delivered today lives in the day pulse. */}
      <Rise index={section++} play={play}>
        <View style={[s.row, { alignItems: "stretch", gap: 8 }]}>
          {counts.map(({ status, label, count, icon }) => (
            <View key={status} style={{ flex: 1, minWidth: 0 }}>
              <Press accessibilityLabel={label + "، " + countAr(count, ORDERS)} onPress={() => onOrders(status)} style={[s.card, { padding: 12, gap: 2, flexGrow: 1 }]}>
                <View style={[s.row, { justifyContent: "space-between" }]}>
                  <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: colors.soft, alignItems: "center", justifyContent: "center" }}>
                    <Icon name={icon} size={16} color={colors.primary} />
                  </View>
                  <RollingNumber value={count} format={(n) => String(n)} style={{ fontSize: 22, fontWeight: "700", lineHeight: 28, fontVariant: ["tabular-nums"] }} />
                </View>
                <Text style={[s.muted, { fontSize: 13, lineHeight: 20 }]} numberOfLines={2}>{label}</Text>
              </Press>
            </View>
          ))}
        </View>
      </Rise>

      <Rise index={section++} play={play}>
        <Press accessibilityLabel="افتح حسابي والتحصيل" onPress={onAccount} style={[s.card, s.row, { gap: 12 }]}>
          <View style={[s.iconButton, { backgroundColor: colors.soft, borderWidth: 0 }]}>
            <Icon name="wallet" />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={s.muted}>المتبقي للإدارة</Text>
            {hideBalance ? (
              <Text style={{ fontSize: 20, lineHeight: 30, fontWeight: "700" }}>••••</Text>
            ) : (
              <RollingNumber value={Number(data.balance?.balance || 0)} format={(n) => money(n, currency)} style={{ fontSize: fit(money(Number(data.balance?.balance || 0), currency), Math.min(windowWidth, 760) - 144, 20), lineHeight: 30, fontWeight: "700", fontVariant: ["tabular-nums"] }} />
            )}
          </View>
          {chevron}
        </Press>
      </Rise>
      {preparationTotal > 0 && !prepare && <Button label="سلة المنتجات · جاهزة" outline icon="checkc" onPress={onBasket} />}
    </ScrollView>
    </Pull>
  );
}
