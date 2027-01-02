import React, { useRef, useState } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, TextInput, View, useWindowDimensions, type TextStyle, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, Eye, EyeOff, Ellipsis, MapPin, PanelsTopLeft, Rows3, Search, SlidersHorizontal, UsersRound } from "lucide-react-native";
import Svg, { Path } from "react-native-svg";
import { CountBadge, inputFontSize, readFreeLineOffer } from "@naturecare/ui";
import { useCorners, usePalette, useTextScale, useThemeName } from "../../design/Theme";
import { JasmineIcon } from "../../design/JasmineIcon";
import { continuous, font, shadow } from "../../design/tokens";
import { Txt } from "../../design/kit";
import { useFeedback } from "../../design/Feedback";
import { formatMoney, isolateLtr, keepTogether } from "../../design/format";
import { orderStatusLabel, type Order } from "../model";
import { Photo, StateBadge, thumbOf } from "../parts";
import { SearchClear, rtlRow, Sheet } from "../storefront/controls";
import { filtersLabel } from "../storefront/orderToolbar";
import { showsWebRefresh } from "../storefront/WebRefresh";
import { orderMeaning } from "../storefront/meaning";
import { deliveredPoints, deliveredProfit } from "../storefront/orderHistory";
import { destination, itemCount, statusTime, type OrderProducts, type Density } from "../storefront/ordersJasmine";
import { isShippingOutcome, shippingBadgeLabel, shippingMeaning, type ShippingOrder } from "../storefront/shipping";
import { ShippingOutcome } from "../storefront/ShippingParts";
import { trackingRoute, type TrackingStatus } from "../storefront/orderTracking";
import { timing, useReducedMotionSetting } from "../../design/motion";
import Animated, { Easing,withTiming,useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { dragClickGuard } from "../storefront/navigationGeometry";
import { useStableCallback } from "../stable";

export type JewelName = React.ComponentProps<typeof JasmineIcon>["name"];
export const cream = "#fffef6", honey = "#f6d993", pine = "#133a28", mist = "#e4efda";
// The approved deep green belongs to the green palettes. In the others the same surfaces take the palette's own band and
// the inks measured on it (palettes.ts).
export function useBand() {
  const c = usePalette(), theme = useThemeName();
  return theme === "nature" || theme === "night"
    ? { ground: ["#062f20", "#0b452d", "#135a39"] as const, key: ["#1f6043", "#083421"] as const, cream, honey, mist }
    : { ground: [c.heroFrom, c.heroTo] as const, key: [c.heroTo, c.heroFrom] as const, cream: c.onHero, honey: c.heroAccent, mist: c.onHero };
}
export const tap = { opacity: 0.76 };
export function Label({ size = 13, bold = false, color, children, style, ...props }: {
  size?: number; bold?: boolean; color?: string; children: React.ReactNode; style?: StyleProp<TextStyle>;
} & Omit<React.ComponentProps<typeof Txt>, "style" | "children">) {
  const scale = useTextScale();
  return <Txt {...props} style={[{ fontSize: Math.round(size * scale), lineHeight: Math.round(size * 1.5 * scale),
    fontFamily: bold ? font.bold : font.regular }, color ? { color } : undefined, style]}>{children}</Txt>;
}

export function Toolbar({ wallet, customers, hidden, setHidden, density, setDensity, active, openFilters,
  query, setQuery, input, focus, submit, more, refresh, sort }: {
  refresh: React.ReactNode; sort?: React.ReactNode;
  wallet?: () => void; customers: () => void; hidden: boolean; setHidden?: (flag: boolean) => void;
  density: Density; setDensity: (density: Density) => void; active: number; openFilters: () => void;
  query: string; setQuery: (s: string) => void; input: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  focus: (focused: boolean) => void; submit: () => void; more: () => void;
}) {
  const c = usePalette(), scale = useTextScale(), { width } = useWindowDimensions();
  const tight = (width - (showsWebRefresh() ? 44 : 0)) / scale < 340;
  const [focused, setFocused] = useState(false);
  const band = useBand();
  const tick = useFeedback(), Privacy = hidden ? EyeOff : Eye, DensityIcon = density === "compact" ? PanelsTopLeft : Rows3;
  return <View style={{ paddingHorizontal: 14, backgroundColor: c.ivory, gap: 1 }}>
    <View style={[s.line, { minHeight: 45 }]}>
      <Label bold size={tight ? 19 : 22} accessibilityRole="header" style={s.flex}>طلباتي</Label>
      {sort}
      {wallet && <Pressable accessibilityRole="button" accessibilityLabel="طلباتي من رصيدي" onPress={wallet} style={({ pressed }) => [s.walletTarget, pressed && tap]}>
        <View style={[s.wallet,{ borderColor: c.gold, backgroundColor: c.surface }]}>
          <JasmineIcon name="wallet" size={25} />
          {!tight && <Label bold>من رصيدي</Label>}
        </View>
      </Pressable>}
      <Pressable accessibilityLabel="العملاء" accessibilityRole="button" style={({ pressed }) => [s.tool, pressed && tap]} onPress={customers}><UsersRound size={21} color={c.brand} /></Pressable>
      {setHidden && <Pressable accessibilityRole="button" accessibilityLabel={hidden ? "إظهار المبالغ" : "إخفاء المبالغ"}
        style={({ pressed }) => [s.tool, pressed && tap]} onPress={() => { tick(); setHidden(!hidden); }}><Privacy size={20} color={c.brand} /></Pressable>}
      {refresh}
      <Pressable accessibilityRole="button" accessibilityLabel="خيارات طلباتي" onPress={more} style={({ pressed }) => [s.tool, pressed && tap]}><Ellipsis size={21} color={c.brand} /></Pressable>
    </View>
    <View style={[s.line,{ gap: 7 }]}>
      <Pressable accessible={false} onPress={() => input.current?.focus()} style={({ pressed }) => [s.search, pressed && tap,
        { backgroundColor: c.surface, borderColor: focused ? c.brand : c.lineStrong }]}>
        <Search size={19} color={c.brand} />
        <TextInput ref={input} accessibilityLabel="بحث" value={query} onChangeText={setQuery} maxLength={80} returnKeyType="search"
          placeholder={tight ? "ابحثي عن طلب" : "اسم، طلب أو هاتف"} placeholderTextColor={c.inkSoft}
          onFocus={() => { setFocused(true); focus(true); }} onBlur={() => { setFocused(false); focus(false); }}
          onSubmitEditing={submit} autoCorrect={false} style={[s.input,{ fontSize: inputFontSize(Math.round(14 * scale)), color: c.ink }]} />
        {!!query && <SearchClear query={query} clear={() => setQuery("")} />}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={filtersLabel(active)} onPress={openFilters} style={({ pressed }) => pressed && tap}>
        <LinearGradient colors={band.key} style={[s.tool,{ borderRadius: 15 }]}><SlidersHorizontal size={20} color={band.cream} /></LinearGradient>
        <CountBadge count={active} testID="orders-filter-count" style={{ position: "absolute", top: -5, left: -4 }} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={density === "compact" ? "عرض المنتجات والعنوان" : "عرض مختصر"}
        onPress={() => { tick(); setDensity(density === "compact" ? "detailed" : "compact"); }}
        style={({ pressed }) => [s.tool,{ borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },pressed && tap]}><DensityIcon size={20} color={c.ink} /></Pressable>
    </View>
  </View>;
}

export function StatusTab({ travel=0,name, title = name, count, selected, choose, attention }: {
  travel?:number;name: string; title?: string; count?: number; selected: boolean; choose: () => void; attention?: boolean;
}) {
  const c = usePalette(), tick = useFeedback();
  const bg = selected ? c.brand : attention && count ? c.warningSoft : "transparent";
  return <Pressable accessibilityRole="button" accessibilityLabel={count == null ? title : `${title} (${count})`} accessibilityState={{ selected }} onPress={() => { tick(); choose(); }}
    style={({ pressed }) => [s.line,{ gap: 5, minHeight: 44, paddingHorizontal: 2 },pressed && tap]}>
    <Label bold size={13} color={selected ? c.brand : c.inkSoft}>{name}</Label>
    <Label numeric bold size={11} color={selected ? c.onBrand : attention && count ? c.warning : c.inkSoft}
      style={{ minWidth: 20, paddingHorizontal: 5, lineHeight: 20, borderRadius: 10, overflow: "hidden", textAlign: "center", backgroundColor: bg }}>
      {count ?? "…"}
    </Label>
    {selected && (Platform.OS!=="web"?<StatusMarker travel={travel}/>:<LinearGradient colors={["#e8be64","#95651d"]} start={{x:0,y:0}} end={{x:1,y:0}} style={s.indicator} />)}
  </Pressable>;
}

function StatusMarker({travel}:{travel:number}){
 const quiet=useReducedMotionSetting(), progress=useSharedValue(quiet?1:0), start=useRef(travel).current;
 React.useEffect(()=>{progress.set(quiet?1:withTiming(1,{duration:404,easing:Easing.linear}))},[quiet,progress])
 const style=useAnimatedStyle(()=>{
  const t=progress.get(),k=Math.exp(-6.3*t)*(Math.cos(6*t)+1.05*Math.sin(6*t))*(1-t*t);
  return {transform:[{translateX:start*k},{scaleX:1+.24*Math.sin(Math.PI*t)*Math.exp(-1.3*t)}]}
 })
 return <Animated.View pointerEvents="none" style={[s.indicator,style]}><LinearGradient colors={["#e8be64","#95651d"]} start={{x:0,y:0}} end={{x:1,y:0}} style={StyleSheet.absoluteFill}/></Animated.View>
}

export function OrderArt() {
  return <View pointerEvents="none" style={s.art}>
    <Svg height="100%" width="100%" viewBox="0 0 200 160" preserveAspectRatio="none">
      {Array.from({ length: 15 }, (_, j) => <Path key={j} d={`M${-13+j*3} -6 Q${198+j*2} 14 ${77+j*3} 84 T${110+j*6} 173`} fill="none" stroke="#d9c17b" strokeWidth={0.6} />)}
    </Svg>
  </View>;
}

export function OrderCover({ order, shipping, progress = false }: { order: Order; shipping?: ShippingOrder; progress?: boolean }) {
  const { ground, cream, honey } = useBand();
  const route = trackingRoute(order.status as TrackingStatus, shipping?.stage ?? undefined, order.attempt_result);
  const status = shipping ? shippingBadgeLabel(shipping) : orderStatusLabel(order.status, order.attempt_result);
  return <LinearGradient colors={ground} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.55 }} style={s.cover}>
    <OrderArt />
    <View style={[s.line,{ gap: 10 }]}>
      <View style={s.flex}>
        <View style={[s.line,{flexWrap:"wrap",columnGap:8,rowGap:2}]}>
          <Label color={honey} bold selectable>طلب {order.order_no}</Label>
          <Label color={honey} style={{maxWidth:"100%"}} selectable accessibilityLabel={status} accessibilityLiveRegion="polite">{status}</Label>
        </View>
        <Label color={cream} size={21} bold selectable>{order.customer_name}</Label>
      </View>
      <JasmineIcon name={shipping || order.status === "in_delivery" ? "truck" : order.status === "delivered" ? "package" : "order"} size={68} />
    </View>
    {progress && route.current >= 0 && !["cancelled", "returned"].includes(order.status) && <View style={s.track}>
      {route.stops.map((step,i) => <View style={[s.flex,{ alignItems: "center", gap: 4 }]} key={step.kind}>
        <View style={{ height: 3, width: "96%", borderRadius: 4, backgroundColor: i <= route.current ? honey : "#ffffff38" }} />
        <Label size={11} style={{ textAlign: "center" }} color={step.active ? honey : cream} bold={step.active}>{step.label}</Label>
      </View>)}
    </View>}
  </LinearGradient>;
}

export function OrderImage({ item, products, size }: { item?: Order["items"][number]; products?: OrderProducts; size: number }) {
  const p = item?.product_id ? products?.get(item.product_id) : undefined, src = p && thumbOf(p);
  const placeholder = <View accessible accessibilityRole="image" accessibilityLabel="الصورة غير متاحة">
    <JasmineIcon name="package" size={size - 3} />
  </View>;
  return <View pointerEvents="none" style={[s.image,{ width: size, height: size }]}>
    {p && src ? <View style={{ width: size }}><Photo uri={src} product={p} height={size} label={item?.name ?? p.name} fit="cover" fallback={placeholder} /></View>
      : placeholder}
  </View>;
}

export function OrderLines({ order, products, shipping, green, compact, selectable }: {
  order: Order; products?: OrderProducts; shipping?: ShippingOrder; green?: boolean; compact?: boolean; selectable?: boolean;
}) {
  const c = usePalette(), { cream, honey, mist } = useBand();
  return <View style={{ gap: 3 }}>
    {(compact ? order.items.slice(0,1) : order.items).map((item,i) => <View key={i} style={[s.line,{ gap: 6 }]}>
      {green && <OrderImage item={item} products={products} size={26} />}
      <Label size={12} selectable={selectable} color={green ? cream : c.ink} style={s.flex}>{item.name} <Label size={12} bold color={green ? honey : c.brand}>× {item.qty}</Label>
        {readFreeLineOffer(item.offer)?.role === "free" ? " · هدية" : ""}
        {!!item.returned_qty && " · مرتجع " + item.returned_qty}
        {compact && order.items.length > 1 ? " " + isolateLtr("+" + (order.items.length - 1)) : ""}</Label>
    </View>)}
    {!compact && <View style={[s.line,{ gap: 6 }]}>
      <MapPin size={14} color={green ? mist : c.brand} />
      <Label size={12} selectable={selectable} color={green ? mist : c.inkSoft} style={s.flex}>{destination(order,shipping)}</Label>
    </View>}
  </View>;
}

export function HistoryCard({ order, shipping, products, density, open, more, hidden, label, children, waiting, pinned }: {
  order: Order; shipping?: ShippingOrder; products?: OrderProducts; density: Density; open: () => void;
  more?: () => void; hidden: boolean; label: string; children?: React.ReactNode; waiting?: boolean; pinned?: boolean;
}) {
  const c = usePalette(), reduced = useReducedMotionSetting(), corners = useCorners();
  const dx = useSharedValue(0);
  const [guard] = useState(() => dragClickGuard<string>());
  const options = useStableCallback(() => more);
  const settle = useStableCallback(() => dx.set(reduced ? 0 : timing(0,185)));
  const [swipe] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_,g) => !!options() && g.numberActiveTouches === 1 && Math.abs(g.dx)>14 && Math.abs(g.dx)>1.75*Math.abs(g.dy),
    onPanResponderMove: (_,g) => dx.set(Math.max(-76,Math.min(76,g.dx))),
    onPanResponderRelease: (_,g) => {
      settle();
      guard.dragEnd(Platform.OS === "web" ? "mouse" : "touch");
      if (Math.abs(g.dx)>60 || Math.abs(g.dx)>27 && Math.abs(g.vx)>0.55) options()?.();
    },
    onPanResponderTerminate: settle,
  }));
  const motion = useAnimatedStyle(() => ({transform:[{translateX:dx.get()}]}));
  const hint = useAnimatedStyle(() => ({opacity:Math.min(1,Math.abs(dx.get())/44)}));
  const press = () => { if (guard.allows(order.id)) open(); };
  const pressIn = () => guard.pressIn(order.id);
  const outcome = isShippingOutcome(shipping);
  const ended = order.status === "cancelled" || order.status === "returned", done = order.status === "delivered";
  const m = shipping ? shippingMeaning(shipping) : waiting ? "attention" : orderMeaning(order.status);
  const ink = m === "attention" ? c.warning : m === "problem" ? c.danger : m === "done" ? c.success : c.brand;
  const [stamp,time] = statusTime(order).split(" · ");
  const when = keepTogether((order.status_at ? "آخر حالة" : "سُجّل") + " · " + stamp);
  const points = deliveredPoints(order);
  const summaryId = "order-summary-" + React.useId();
  const total = hidden ? "••••" : formatMoney(order.total);
  const profit = hidden ? "••••" : formatMoney(ended ? 0 : deliveredProfit(order));
  const profitLabel = ended ? "الربح المستحق" : done ? "ربح التسليم" : "الربح المتوقع";
  const hintText = Platform.OS !== "web" ? [
    ...(density === "detailed" ? [...order.items.map(item => item.name + " × " + item.qty), destination(order,shipping)] : []),
    ...(!outcome && !hidden ? ["الإجمالي " + total, profitLabel + " " + profit] : []),
    ...(!outcome && points != null ? ["النقاط " + points] : []),
  ].join("، ") : undefined;
  return <View {...swipe.panHandlers} style={[{ marginBottom:10 }, Platform.OS === "web" && ({touchAction:"pan-y pinch-zoom"} as ViewStyle)]}>
    {!!more && <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill,s.line,{backgroundColor:c.brand,justifyContent:"space-between",borderRadius:corners.lg,paddingHorizontal:12},hint]}>
      <Label size={12} color={c.onBrand} bold>اختصارات</Label><Label size={12} color={c.onBrand} bold>اختصارات</Label>
    </Animated.View>}
    <Animated.View style={[s.paper,{ borderRadius:corners.lg,borderColor: pinned ? c.gold : c.line, backgroundColor: c.surface },motion]}>
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      {...(Platform.OS === "web" ? { "aria-describedby":summaryId } : { accessibilityHint:hintText || undefined })}
      onPressIn={pressIn} onPress={press} onLongPress={more}
      style={({ pressed }) => [pressed && { opacity: 0.78, transform: [{ scale: reduced ? 1 : 0.988 }] }]}>
      <View style={[s.line,{ alignItems: "flex-start", gap: 8 }]}>
        <View>
          <OrderImage products={products} item={order.items[0]} size={48} />
          {order.items.length > 1 && <Label size={11} bold style={[s.plus,{backgroundColor:c.brandSoft}]}>{isolateLtr("+" + (order.items.length - 1))}</Label>}
        </View>
        <View style={s.flex}>
          <Label size={16} bold>{order.customer_name}</Label>
          <Label size={12} tone="soft">{[order.area || order.province, itemCount(order)].filter(Boolean).join(" · ")}</Label>
        </View>
        <View style={{ alignItems:"flex-start", maxWidth: "42%", gap: 2 }}>
          <StateBadge meaning={m} align="start" label={shipping ? shippingBadgeLabel(shipping) : orderStatusLabel(order.status,order.attempt_result)} />
          <Label size={12} tone="soft">{isolateLtr("#"+order.order_no)}</Label>
        </View>
      </View>
      <View style={[s.line,{ justifyContent:"space-between", flexWrap: "wrap", columnGap: 12, rowGap: 2, marginTop: 4 }]}>
        <Label size={12} color={ink}>{pinned ? "مثبّت · " : ""}{["no_answer","closed"].includes(order.status) ? "تعذّر التواصل · راجعي وقت الاستلام" : ""}</Label>
        <View style={[s.line,{columnGap:4,flexWrap:"wrap"}]}>
          <Label testID={`order-moment-${order.id}`} size={12} tone="soft">{when}</Label>
          {!!time && <Label size={12} tone="soft">{time}</Label>}
        </View>
      </View>
      {children}
      <View nativeID={Platform.OS === "web" ? summaryId : undefined}>
        {density === "detailed" && <View style={[s.rule,{borderColor:c.line}]}><OrderLines order={order} products={products} shipping={shipping} /></View>}
        <View style={[s.line,{ borderTopWidth:1, borderColor:c.line, marginTop:7, minHeight:45, columnGap:12, rowGap:4, paddingVertical:6, flexWrap:"wrap", paddingLeft:more ? 34 : 0 }]}>
          {outcome && shipping ? <ShippingOutcome shipping={shipping} /> : <>
            <Label tone="soft" size={12}>الإجمالي <Label testID="motion-amount-total" size={13} bold numeric>{total}</Label></Label>
            <Label tone="soft" size={12}>{profitLabel} <Label size={13} bold numeric>{profit}</Label></Label>
            {points != null && <Label tone="soft" size={12}>النقاط {points}</Label>}
          </>}
        </View>
      </View>
    </Pressable>
    {more && <Pressable accessibilityRole="button" accessibilityLabel={"خيارات طلب "+order.order_no} onPress={more}
      style={({ pressed }) => [s.tool,{position:"absolute",left:3,bottom:0},pressed && tap]}><Ellipsis size={19} color={c.brand} /></Pressable>}
    </Animated.View>
  </View>;
}

type Choice = { name: string; icon: JewelName; choose: () => void; note?: string };
export function OrdersMenu({ title, close, choices, children }: { title: string; close: () => void; choices: Choice[]; children?: React.ReactNode }) {
  const c = usePalette(), dismiss = useRef<(() => void) | null>(null), after = useRef<(() => void) | undefined>(undefined);
  return <Sheet title={title} closeRef={dismiss} onClose={() => { close(); after.current?.(); }}>
    {children}
    <View style={[s.menu,{backgroundColor:c.surface,borderColor:c.line}]}>
      {choices.map((option,index) => <Pressable key={option.name} accessibilityRole="button"
        style={({ pressed }) => [s.choice,{borderColor:c.line, borderTopWidth:index ? 1 : 0},pressed && tap]}
        onPress={() => { after.current = option.choose; dismiss.current?.(); }}>
        <JasmineIcon name={option.icon} size={32} />
        <View style={s.flex}><Label size={15} bold>{option.name}</Label>{!!option.note && <Label tone="soft">{option.note}</Label>}</View>
        <ChevronLeft size={18} color={c.inkSoft} />
      </Pressable>)}
    </View>
  </Sheet>;
}

const s = StyleSheet.create({
  flex:{ flex:1, minWidth:0 },
  line:{ ...rtlRow },
  tool:{ width:44,minHeight:44,alignItems:"center",justifyContent:"center" },
  walletTarget:{ minHeight:44,minWidth:44,alignItems:"center",justifyContent:"center" },
  wallet:{ ...rtlRow, borderRadius:22, gap:5, minHeight:34, paddingHorizontal:9, borderWidth:0.6 },
  input:{ flex:1,minWidth:0,padding:0,...(Platform.OS === "web" ? { outlineStyle:"none" } as unknown as TextStyle : {}),fontFamily:font.regular,textAlign:"right",writingDirection:"rtl" },
  search:{ ...rtlRow, flex:1, minWidth:0, minHeight:44, gap:6, paddingHorizontal:12, borderWidth:1, borderRadius:15, ...continuous },
  indicator:{position:"absolute",bottom:0,left:0,right:0,height:3,borderRadius:4},
  art:{ position:"absolute", left:"-12%",top:-22,width:"68%",height:"117%",opacity:0.17 },
  cover:{ overflow:"hidden",borderRadius:22,...continuous,padding:15,gap:12 },
  track:{ ...rtlRow, alignItems:"flex-start" },
  image:{ overflow:"hidden",borderRadius:9,backgroundColor:"#fffcf5",alignItems:"center",justifyContent:"center" },
  paper:{ borderWidth:1,borderRadius:21,...continuous,paddingHorizontal:13,paddingTop:11,...shadow.card },
  plus:{ position:"absolute", bottom:-3, left:-3, paddingHorizontal:4,borderRadius:10,overflow:"hidden" },
  rule:{ paddingTop:6,marginTop:7,borderTopWidth:1 },
  menu:{ borderWidth:1,borderRadius:20,...continuous,overflow:"hidden" },
  choice:{ ...rtlRow, padding:12,gap:10,minHeight:60 },
});
