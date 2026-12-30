// Every setting of the phone, one part each, in the order of its page. A choice is tried where it is made: the line of an order, the button that
// records a delivery and the shelf of the sale answer it at once, with what he chooses and has not kept yet. The search in the settings shows the
// very same parts. Nothing tried here is recorded anywhere.
import React, { useEffect, useState } from "react";
import { Animated, Platform, Pressable, View, useWindowDimensions } from "react-native";
import { useAnimatedValue } from "./animation";
import Svg, { Path } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { SwipeActions } from "@naturecare/ui/src/SwipeActions";
import { Amount, Bill, BillTotal, Chip, Ground, IconTile, L, Landing, LeafButton, LeafIcon, Lit, Note, OrderRow, Petal, Row, Rows, RoundButton, Segments, Stub, Facts, alpha, landRun, leaf, springOf, useGutter, useLeaf, type OrderLine } from "@naturecare/ui";
import { countAr, PIECES, type CountForms } from "../domain/arabic";
import { defaultLenses, lensKeys, lensLabels, orderLayout, parseLenses, serializeLenses, sortChoices, withLayout, type LensKey, type OrderLayout } from "../domain/lens";
import { money } from "../domain/model";
import { choiceNames } from "../domain/prefChanges";
import { suggestion } from "../domain/salePreset";
import { scanKeysAvailable } from "../services/scanKeys";
import { playDelivered } from "../services/soundSample";
import { useSystemReducedMotion } from "./primitives";
import { HoldToConfirm } from "./DeliveryConfirm";
import { HoursBlock, LevelBlock, TemplatesBlock } from "./FollowupPrefs";
import { NavBar, NavHome, NavShape } from "./NavEditor";
import { Block, Pick, Toggle, UNSAVED, line, useDesk } from "./SettingDesk";
import { Dressed, LiveLine, ThemeTiles } from "./ThemeStudio";

const native = Platform.OS !== "web";
const NOTHING = "لم يحدث شيء الآن";
const KINDS: CountForms = { one: "صنف واحد", two: "صنفان", few: "أصناف", many: "صنفاً" };

/* ───────── شاشتك ───────── */
function Theme() {
  const { draft, set } = useDesk();
  return <Block title="ألوان التطبيق" keys={["theme"]}><ThemeTiles value={draft.theme} onChange={(theme) => set({ theme })} /></Block>;
}
function Font() {
  const { draft } = useDesk();
  return (
    <Block title="حجم النص" keys={["font"]}>
      <Pick k="font" label="حجم النص" items={[{ key: "normal", label: "عادي", name: "حجم النص عادي" }, { key: "large", label: "كبير", name: "حجم النص كبير" }]} />
      <LiveLine prefs={{ theme: draft.theme, font: draft.font }} style={{ marginTop: 12, marginHorizontal: -10 }} />
    </Block>
  );
}
function Motion() {
  const { draft } = useDesk(), c = useLeaf(), system = useSystemReducedMotion(), at = useAnimatedValue(0), [wide, setWide] = useState(0), full = draft.motion === "full" && !system;
  const run = () => {
    at.stopAnimation();
    if (full) { at.setValue(0); Animated.sequence([Animated.spring(at, { toValue: 1, ...springOf("page"), useNativeDriver: native }), Animated.delay(180), Animated.spring(at, { toValue: 0, ...springOf("page"), useNativeDriver: native })]).start(); return; }
    at.setValue(1);
    landRun(Animated.timing(at, { toValue: 0, duration: 160, useNativeDriver: native }), () => at.setValue(0), 160);
  };
  useEffect(() => () => at.stopAnimation(), [at]);
  return (
    <Block title="الحركة" keys={["motion"]} note={system ? "الحركة مقلّلة من إعدادات هاتفك، فتبقى مخففة هنا أيضاً." : "إن قلّلت الحركة من إعدادات الهاتف تبقى مخففة هنا أيضاً."}>
      <Pick k="motion" label="الحركة" items={[{ key: "full", label: "كاملة" }, { key: "reduced", label: "مخففة" }]} />
      <Pressable accessibilityRole="button" accessibilityLabel="جرّب الحركة" onPress={run} onLayout={(event) => setWide(event.nativeEvent.layout.width)}
        style={({ pressed }) => [line, { justifyContent: "space-between", marginTop: 12, padding: 10, paddingLeft: 18, minHeight: 70, backgroundColor: pressed ? c.pressed : c.wash }, leaf("body")]}>
        <Animated.View style={full ? { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, -Math.max(0, wide - 78)] }) }] } : { opacity: at.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}><Stub no={45} tone="now" /></Animated.View>
        <Animated.View style={[line, { gap: 8, opacity: full ? at.interpolate({ inputRange: [0, 0.4], outputRange: [1, 0], extrapolate: "clamp" }) : 1 }]}><LeafIcon name="refresh" size={19} color={c.primary} /><L weight={600} color={c.primary}>جرّبها</L></Animated.View>
      </Pressable>
    </Block>
  );
}
function Vibration() {
  const { draft, say } = useDesk();
  return (
    <Block>
      <Rows ground>
        <Toggle k="haptics" title="الاهتزاز عند اللمس" note="عند التأكيد والسحب والأخطاء" />
        {draft.haptics && Platform.OS !== "web" && <Row icon="flash" title="جرّب الاهتزاز" onPress={() => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); say("اهتز الهاتف، إن كان يدعم الاهتزاز", { icon: "flash" }); }} />}
      </Rows>
    </Block>
  );
}
function Sounds() {
  const { draft, say } = useDesk();
  return (
    <Block>
      <Rows ground>
        <Toggle k="telecomSounds" title="أصوات خدمات الاتصالات" note="عند نجاح شحن الرصيد أو فشله" />
        {draft.telecomSounds && <Row icon="bell" title="اسمع صوت النجاح" onPress={() => { playDelivered(); say("هذا صوت نجاح الشحن", { icon: "bell" }); }} />}
      </Rows>
    </Block>
  );
}

/* ───────── بطاقات الطلبات ───────── */
type Sample = { no: number; name: string; area: string; place: string; amount: number | null; items: string; note?: string; waits?: string };
const samples: Sample[] = [
  { no: 45, name: "سمر حمدان", area: "المزة", place: "الطابق 3، بناء الياسمين 14", amount: 215000, items: "زيت الورد ×2، شامبو الأعشاب", note: "الجرس معطّل، اتصل عند وصولك" },
  { no: 50, name: "هالة درويش", area: "المزة", place: "الطابق 1، بناء 22", amount: null, items: "صابونة الفحم" },
  { no: 48, name: "رغد الأتاسي", area: "كفرسوسة", place: "الطابق 2، بناء 7", amount: 120000, items: "معجون النعناع ×2", waits: "في الكيس 1 من 2" },
  { no: 52, name: "مرام القباني", area: "كفرسوسة", place: "الطابق 6، بناء 18", amount: 96000, items: "مقشّر القهوة" },
  { no: 57, name: "ريم العظمة", area: "المالكي", place: "الطابق 4، بناء 3", amount: 64500, items: "زيت الورد" },
  { no: 61, name: "نور الحكيم", area: "المالكي", place: "الطابق 5، بناء 9", amount: 180000, items: "شامبو الأعشاب ×3" },
];
/** An order as the lists show it, with what he chooses now. */
function SampleLine({ order }: { order: Sample }) {
  const { draft, say } = useDesk(), c = useLeaf(), roomy = draft.cardDensity === "comfortable", dense = draft.cardDensity === "dense", left = draft.hand === "left";
  const call = <RoundButton key="call" icon="phone" label={`اتصل بـ ${order.name}`} box onPress={() => say("هنا يُفتح الاتصال. " + NOTHING, { icon: "phone" })} />;
  const lines: OrderLine[] = dense ? [] : [
    ...(roomy || draft.cardItems ? [{ icon: "bag", text: order.items, tone: "quiet" as const }] : []),
    ...(roomy && draft.cardNote && order.note ? [{ icon: "note", text: order.note, tone: "quiet" as const }] : []), ...(order.waits ? [{ icon: "bag", text: order.waits }] : [])];
  const row = (
    <OrderRow no={order.no} dense={dense} name={order.name} place={draft.cardAddress ? order.place : order.area} tone={order.amount === null ? "free" : ""} amount={order.amount === null ? "لا تحصّل" : draft.hideBalance ? "•••••" : money(order.amount, "")} amountColor={order.amount === null ? c.info : c.text}
      lines={lines} onPress={() => say("هنا يُفتح الطلب. " + NOTHING, { icon: "info" })} tools={!dense && !roomy && draft.cardContacts ? call : undefined}>
      {roomy && <View style={{ flexDirection: left ? "row" : "row-reverse", alignItems: "center", gap: 8, marginTop: 4 }}><LeafButton size="small" kind="second" icon="user" label="أنا عند الزبون" onPress={() => say("هنا يُفتح الطلب عند الزبون. " + NOTHING, { icon: "info" })} style={{ flex: 1 }} />{draft.cardContacts && call}</View>}
    </OrderRow>
  );
  if (!draft.swipeOrder) return row;
  return (
    <SwipeActions haptics={draft.haptics} quick={draft.swipeFast} radius={0}
      back={{ label: "اتصل", icon: <LeafIcon name="phone" size={22} color="#FFFFFF" />, color: c.action, onAction: () => say("سحبت لليمين: يُفتح الاتصال. " + NOTHING, { icon: "phone" }) }}
      forward={{ label: "سجّل نتيجة", icon: <LeafIcon name="flag" size={22} color="#FFFFFF" />, color: c.warn, onAction: () => say("سحبت لليسار: تُفتح حالات الطلب. " + NOTHING, { icon: "flag" }) }}>
      <View style={{ backgroundColor: c.bg }}>{row}</View>
    </SwipeActions>
  );
}
/** The window over the settings of the card: real lines that answer every choice under it. */
export function CardWindow() {
  const c = useLeaf(), { height } = useWindowDimensions(), side = useGutter(), { draft } = useDesk();
  return (
    <View testID="card-preview" style={{ height: Math.max(170, Math.min(300, height * 0.35)), marginHorizontal: 6, backgroundColor: c.bg, borderRadius: 30, borderBottomLeftRadius: 11, boxShadow: `0px 16px 30px -16px ${alpha(c.shadow, 0.42)}, 0px 0px 0px 0.5px ${alpha(c.shadow, 0.08)}`, zIndex: 4 }}>
      <View style={{ flex: 1, overflow: "hidden", borderRadius: 30, borderBottomLeftRadius: 11, paddingHorizontal: side - 6, paddingTop: 8 }}>
        <Dressed prefs={draft}><View key={draft.cardDensity}>{samples.map((order) => <SampleLine key={order.no} order={order} />)}</View></Dressed>
        <LinearGradient pointerEvents="none" colors={[alpha(c.bg, 0), c.bg]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 44 }} />
      </View>
    </View>
  );
}
function Density() {
  return <Block title="حجم البطاقة" keys={["cardDensity"]}><Pick k="cardDensity" label="حجم البطاقة" items={(["comfortable", "compact", "dense"] as const).map((key) => ({ key, label: choiceNames.cardDensity[key], name: "حجم البطاقة " + choiceNames.cardDensity[key] }))} /></Block>;
}
/** Where the size of the card decides by itself, the switch says so and rests. */
function Shows({ solo }: { solo?: boolean }) {
  const { draft } = useDesk(), size = draft.cardDensity, name = `«${choiceNames.cardDensity[size]}»`, inside = `داخل الطلب في ${name}`, dense = size === "dense";
  return (
    <Block title="ما تعرضه البطاقة" keys={["cardAddress", "cardNote", "cardContacts", "cardItems", "cards"]}>
      <Rows ground>
        <Toggle k="cardAddress" title="العنوان" {...(dense ? { shown: false, disabled: true, note: inside } : null)} />
        <Toggle k="cardNote" title="ملاحظة الطلب" {...(size === "comfortable" ? null : { shown: false, disabled: true, note: inside })} />
        <Toggle k="cardContacts" title="زر الاتصال" {...(dense ? { shown: false, disabled: true, note: inside } : null)} />
        <Toggle k="cardItems" title="المنتجات" {...(dense ? { shown: false, disabled: true, note: inside } : size === "comfortable" ? { shown: true, disabled: true, note: `ظاهرة دائماً في ${name}` } : null)} />
        <Folded />
      </Rows>
      {solo && <Lines n={1} />}
    </Block>
  );
}
function Folded() {
  const { draft, set, changed } = useDesk(), open = draft.cards === "detailed";
  return <Row title="تفاصيل المنتجات مفتوحة" note={open ? "تظهر مع البطاقة دون لمسة" : "تفتحها بلمسة على البطاقة"} dot={changed.has("cards") ? UNSAVED : undefined} mark="switch" on={open} onPress={() => set({ cards: open ? "compact" : "detailed" })} />;
}
function Lines({ n }: { n: number }) {
  const { draft } = useDesk();
  return <View style={{ marginTop: 12 }}><Dressed prefs={draft}>{samples.slice(0, n).map((order) => <SampleLine key={order.no} order={order} />)}</Dressed></View>;
}
function Swipe({ solo }: { solo?: boolean }) {
  const { draft } = useDesk();
  return (
    <Block note={draft.swipeOrder ? (solo ? "اسحب البطاقة لتجرّب." : "جرّب على البطاقات في الأعلى.") : "الأزرار باقية على البطاقة دائماً."}>
      <Rows ground>
        <Toggle k="swipeOrder" title="سحب البطاقة" note="لليمين اتصال، ولليسار تغيير الحالة" />
        {draft.swipeOrder && <Toggle k="swipeFast" title="السحب السريع" note={draft.swipeFast ? "سحبة قصيرة سريعة تكفي" : "اسحب حتى يتلوّن الشريط ثم اترك"} />}
      </Rows>
      {solo && <Lines n={1} />}
    </Block>
  );
}
function Hand() {
  const { draft, say } = useDesk();
  return (
    <Block title="اليد التي تمسك بها الهاتف" keys={["hand"]} note="تنتقل أزرار بطاقة الزبون إلى جهة إبهامك. اتجاه السحب لا يتغيّر.">
      <Pick k="hand" label="اليد التي تمسك بها الهاتف" items={[{ key: "right", label: "اليمنى" }, { key: "left", label: "اليسرى" }]} />
      <View style={{ flexDirection: draft.hand === "left" ? "row" : "row-reverse", alignItems: "center", gap: 8, marginTop: 12 }}>
        <LeafButton size="small" icon="user" label="أنا عند الزبون" onPress={() => say("هنا يُفتح الطلب عند الزبون. " + NOTHING, { icon: "info" })} style={{ flex: 1 }} />
        <RoundButton icon="phone" label="اتصل" box onPress={() => say("هنا يُفتح الاتصال. " + NOTHING, { icon: "phone" })} />
      </View>
    </Block>
  );
}
function Quick() {
  const { draft } = useDesk();
  return (
    <Block title="أول إجراء عند الضغط المطوّل" keys={["quickAction"]} note={`الضغط المطوّل على بطاقة لم تُؤكَّد يبدأ بـ «${choiceNames.quickAction[draft.quickAction]}».`}>
      <Pick k="quickAction" label="أول إجراء عند الضغط المطوّل" items={[{ key: "log", label: "سجّل رده", name: "سجّل رد الزبون" }, { key: "whatsapp", label: "واتساب", name: "رسالة واتساب" }, { key: "page", label: "رابط الطلب", name: "أرسل رابط الطلب" }]} />
    </Block>
  );
}

/* ───────── ترتيب القوائم ───────── */
const shapes: Record<OrderLayout, string> = { area: "M12 5h9M3 10h18v4H3zM3 17h18v4H3z", single: "M3 4h18v4H3zM3 10h18v4H3zM3 16h18v4H3z", joined: "M12 5h9M3 9h18v11H3zM3 14.5h18" };
const Shape = ({ of, color, size = 22 }: { of: OrderLayout; color: string; size?: number }) => <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={shapes[of]} fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
const layouts: { key: OrderLayout; label: string; name: string }[] = [{ key: "area", label: "بالمنطقة", name: "بطاقات حسب المنطقة" }, { key: "single", label: "بطاقات", name: "بطاقات فقط" }, { key: "joined", label: "مجمّع", name: "عرض مجمّع" }];
const layoutSaid: Record<OrderLayout, string> = { area: "حسب المنطقة", single: "بطاقات فقط", joined: "عرض مجمّع" };
function Lenses() {
  const { draft, set, changed } = useDesk(), c = useLeaf(), lenses = parseLenses(draft.lenses), [open, setOpen] = useState<LensKey | null>(null);
  const original = serializeLenses(lenses) === serializeLenses(defaultLenses) && !draft.manualOrders && !draft.areaOrder && !draft.statusOrder;
  return (
    <Block title="ترتيب كل قائمة وشكلها" keys={lensKeys.map((key) => "lens:" + key).concat("manualOrders", "areaOrder", "statusOrder")}>
      <Rows ground testID="lens-preferences">
        {lensKeys.map((key) => {
          const lens = lenses[key], shape = orderLayout(lens), on = open === key, sort = sortChoices[key].find((x) => x.key === lens.sort)?.label ?? "";
          const keep = (next: typeof lens) => set({ lenses: serializeLenses({ ...lenses, [key]: next }) });
          return (
            <View key={key}>
              <Lit testID={"lens-" + key} past={-5} accessibilityRole="button" accessibilityLabel={[lensLabels[key], changed.has("lens:" + key) && UNSAVED, sort, layoutSaid[shape]].filter(Boolean).join("، ")} accessibilityState={{ expanded: on }} aria-expanded={on} onPress={() => setOpen(on ? null : key)}
                style={[line, { gap: 13, minHeight: 62, paddingVertical: 8, paddingHorizontal: 16 }]}>
                <Shape of={shape} color={c.primary} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={[line, { gap: 8 }]}><L weight={600} style={{ flexShrink: 1 }}>{lensLabels[key]}</L>{changed.has("lens:" + key) && <Petal />}</View>
                  <L size={13} color={c.muted}>{sort}، {layoutSaid[shape]}</L>
                </View>
                <View style={{ transform: [{ rotate: on ? "180deg" : "0deg" }] }}><LeafIcon name="chev" size={20} color={c.field} /></View>
              </Lit>
              {on && (
                <Landing ms={180} gentle style={{ paddingHorizontal: 14, paddingTop: 4, paddingBottom: 14, gap: 12 }}>
                  <Segments role="radio" label={"شكل قائمة " + lensLabels[key]} value={shape} onChange={(next) => keep(withLayout(lens, next))} items={layouts.map((x) => ({ ...x, testID: "layout-" + x.key, lead: (color) => <Shape of={x.key} color={color} size={20} /> }))} />
                  <View accessibilityRole="radiogroup" accessibilityLabel={"ترتيب قائمة " + lensLabels[key]} style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
                    {sortChoices[key].map((x) => <Chip key={x.key} role="radio" label={x.label} name={`${lensLabels[key]}: ${x.label}`} on={lens.sort === x.key} onPress={() => keep({ ...lens, sort: x.key })} />)}
                  </View>
                </Landing>
              )}
            </View>
          );
        })}
      </Rows>
      {!original && <LeafButton kind="text" size="small" icon="undo" label="أعد كل القوائم إلى ترتيبها الأصلي" onPress={() => set({ lenses: serializeLenses(defaultLenses), manualOrders: "", areaOrder: "", statusOrder: "" })} style={{ marginTop: 6 }} />}
    </Block>
  );
}
function AskPlan() {
  const { draft } = useDesk(), c = useLeaf();
  return (
    <Block>
      <Rows ground><Toggle k="askPlan" title="اسألني عن وقتي عند بدء التوصيل" /></Rows>
      <View style={[line, { gap: 8, marginTop: 10, paddingHorizontal: 4, flexWrap: "wrap" }]}>
        {draft.askPlan ? <><LeafIcon name="clock" size={20} color={c.text} /><L weight={600}>4:45 م، بعد العصر</L><L size={13} color={c.muted}>هكذا تظهر على بطاقة الطلب</L></> : <L size={13} color={c.muted}>يبدأ التوصيل فوراً. تضيف وقتك لاحقاً من الطلب.</L>}
      </View>
    </Block>
  );
}
function ByHand() {
  const { draft } = useDesk(), c = useLeaf(), arrows = draft.reorder === "arrows", [areas, setAreas] = useState(["المزة", "كفرسوسة", "المالكي"]);
  const move = (at: number, by: number) => setAreas((all) => { const next = [...all]; [next[at], next[at + by]] = [next[at + by], next[at]]; return next; });
  return (
    <Block title="كيف ترتّب بيدك" keys={["reorder"]} note={arrows ? "جرّب هنا، وترتيبك الحقيقي لا يتغيّر." : "في ترتيب القوائم تمسك الطلب من هذه العلامة وتسحبه إلى مكانه."}>
      <Pick k="reorder" label="كيف ترتّب بيدك" items={[{ key: "drag", label: "أسحبها" }, { key: "arrows", label: "بالأسهم" }]} />
      <Ground style={{ marginTop: 12, paddingVertical: 6 }}>
        {areas.map((area, i) => (
          <View key={area} style={[line, { minHeight: 56, paddingHorizontal: 16, gap: 8 }]}>
            <L weight={600} style={{ flex: 1 }}>{area}</L>
            {arrows ? <>
              <View style={{ transform: [{ rotate: "180deg" }] }}><RoundButton icon="chev" label={`قدّم ${area}`} disabled={i === 0} onPress={() => move(i, -1)} /></View>
              <RoundButton icon="chev" label={`أخّر ${area}`} disabled={i === areas.length - 1} onPress={() => move(i, 1)} />
            </> : <Grip color={c.field} />}
          </View>
        ))}
      </Ground>
    </Block>
  );
}
const Grip = ({ color }: { color: string }) => <View style={{ width: 24, gap: 5, alignItems: "center" }}>{[0, 1, 2].map((i) => <View key={i} style={{ width: 20, height: 2.5, borderRadius: 2, backgroundColor: color }} />)}</View>;

/* ───────── التجهيز والتسليم ───────── */
function Hold() {
  const { draft, set, currency, say } = useDesk(), v = draft.deliveryHold;
  return (
    <Block title="تأكيد التسليم" keys={["deliveryHold"]} note={v === "tap" ? "لمسة بالخطأ قد تسجّل تسليماً. تناسب قارئ الشاشة." : "جرّب الزر هنا. الطريقة نفسها لتسليم طلبات القبض."}>
      <View accessibilityRole="radiogroup" accessibilityLabel="تأكيد التسليم" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        {(["2", "3", "5", "swipe", "tap"] as const).map((key) => <Chip key={key} role="radio" label={choiceNames.deliveryHold[key]} on={v === key} onPress={() => set({ deliveryHold: key })} />)}
      </View>
      <View key={v} style={{ marginTop: 12 }}>
        <HoldToConfirm testID="hold-try" prefs={draft} pending={false} pendingLabel="" action={v === "swipe" ? "تأكيد التسليم" : `سلّمت الكيس 45 وحصّلت ${draft.hideBalance ? "ثمنه" : money(215000, currency)}`} onConfirm={() => say("تم. هكذا يُسجَّل التسليم، ولم يُسجَّل شيء الآن")} />
      </View>
    </Block>
  );
}
const packed: { name: string; bags: number[]; done?: boolean }[] = [{ name: "معجون النعناع", bags: [45, 52] }, { name: "زيت الورد", bags: [45, 48], done: true }];
function Basket() {
  const { draft } = useDesk(), c = useLeaf(), tiles = draft.basketView === "tiles";
  const one = (item: (typeof packed)[number], alone = true) => (
    <Ground key={item.name} style={[{ padding: 14, gap: 10 }, tiles && { flexGrow: 1, flexBasis: 140 }, !alone && { padding: 0, paddingVertical: 4 }]}>
      <View style={[line, { gap: 12 }]}><IconTile icon="box" /><L weight={700} style={{ flex: 1 }}>{item.name}</L></View>
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
        {item.bags.map((no) => <View key={no} style={[line, { minHeight: 40, paddingHorizontal: 14, gap: 6, backgroundColor: item.done ? c.greenFill : c.paper }, leaf("chip")]}>{item.done && <LeafIcon name="check" size={16} color={c.green} />}<L weight={700} color={item.done ? c.green : c.text}>{no}</L></View>)}
      </View>
    </Ground>
  );
  return (
    <Block title="شكل «حسب الصنف» في التجهيز" keys={["basketView", "basketSide"]}>
      <Pick k="basketView" label="شكل حسب الصنف في التجهيز" items={(["list", "tiles", "progress"] as const).map((key) => ({ key, label: choiceNames.basketView[key] }))} />
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ marginTop: 12, gap: 10, ...(tiles ? { flexDirection: "row-reverse", flexWrap: "wrap" } : null) }}>
        {draft.basketView === "progress" ? <><L size={13} color={c.muted}>بقي توزيعه</L>{one(packed[0])}<L size={13} color={c.muted}>وُزّع</L>{one(packed[1])}</> : tiles ? packed.map((item) => one(item))
          : <Ground style={{ padding: 14, gap: 14 }}>{packed.map((item) => one(item, false))}</Ground>}
      </View>
      <L size={13} color={c.muted} style={{ marginTop: 16, marginBottom: 6 }}>جهة زر التجهيز العائم. تستطيع سحبه إلى أي مكان.</L>
      <Pick k="basketSide" label="جهة زر التجهيز" items={[{ key: "right", label: "اليمين", name: "زر التجهيز على اليمين" }, { key: "left", label: "اليسار", name: "زر التجهيز على اليسار" }]} />
    </Block>
  );
}
function Counted() {
  const { draft, packing } = useDesk(), n = packing(draft.basketCount), kinds = draft.basketCount === "kinds";
  const said = countAr(n, kinds ? KINDS : PIECES);
  return (
    <Block title="ماذا يعدّ رقم التجهيز" keys={["basketCount"]} end={<RoundButton icon="pack" label="زر التجهيز" count={n || undefined} onPress={() => {}} disabled />} note={`الرقم على زر التجهيز الآن: ${n ? "بقي " + said : "كل الأكياس جاهزة"}.`}>
      <Pick k="basketCount" label="ماذا يعدّ رقم التجهيز" items={[{ key: "kinds", label: "الأصناف" }, { key: "units", label: "القطع" }]} />
    </Block>
  );
}
function Scan() {
  // Only on a build that carries the volume-key trigger.
  if (!scanKeysAvailable) return null;
  return <Block><Rows ground><Toggle k="scanVolumeKey" testID="pref-scan-volume" title="زر الصوت يمسح الباركود" note="في الجرد والفواتير، أثناء الضغط عليه. الصوت لا يتغيّر والماسح مفتوح" /></Rows></Block>;
}

/* ───────── البيع الخاص ───────── */
const goods = [{ key: "oil", label: "زيت الورد", admin_price: 80000 }, { key: "shampoo", label: "شامبو", admin_price: 60000 }, { key: "paste", label: "معجون", admin_price: 35000 }];
function Profit() {
  const { draft, currency, changed } = useDesk(), c = useLeaf(), [key, choose] = useState("oil"), on = draft.privateProfit, p = goods.find((x) => x.key === key)!, profit = suggestion(p, draft);
  return (
    <Block>
      <Rows ground><Toggle k="privateProfit" testID="pref-private-profit" title="إضافة ربحي" note={on ? "يُحسب لكل قطعة مدفوعة" : "تبيع بسعر الإدارة"} /></Rows>
      {on && (
        <Landing ms={180} gentle style={{ marginTop: 14 }}>
          <View style={[line, { gap: 8, paddingBottom: 6 }]}><L size={13} color={c.muted}>اقتراح الربح لكل قطعة، من سعر الإدارة</L>{changed.has("saleMargin") && <Petal label={UNSAVED} />}</View>
          <Pick k="saleMargin" label="اقتراح الربح" items={[{ key: "manual", label: "أكتبه بيدي" }, { key: "5", label: "\u20665%\u2069" }, { key: "10", label: "\u206610%\u2069" }]} />
        </Landing>
      )}
      <View accessibilityRole="radiogroup" accessibilityLabel="جرّب على منتج" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, marginTop: 14, marginBottom: 10 }}>
        {goods.map((x) => <Chip key={x.key} role="radio" label={x.label} on={x.key === key} onPress={() => choose(x.key)} />)}
      </View>
      <Bill facts={[{ label: "سعر الإدارة", value: money(p.admin_price, currency) }, on && { label: "ربحك", value: profit ? money(profit, currency) : "تكتبه عند البيع", words: !profit }]} foot={<BillTotal label="يدفع الزبون" value={money(p.admin_price + profit, currency)} />} />
    </Block>
  );
}
const shelf = ["زيت الورد", "مقشّر القهوة", "شامبو الأعشاب", "معجون النعناع"];
function Shelf() {
  const { draft } = useDesk(), c = useLeaf(), grid = draft.saleLayout === "grid", shown = draft.saleAvailable ? shelf.filter((_, i) => i !== 1) : shelf;
  const add = (name: string) => name === shelf[1] ? <L size={13} color={c.muted}>نافد</L>
    : <View style={[{ width: 44, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: draft.saleQuick ? c.action : c.paper }, leaf("chip")]}><LeafIcon name={draft.saleQuick ? "plus" : "leftArrow"} size={20} color={draft.saleQuick ? "#FFFFFF" : c.primary} /></View>;
  return (
    <Block title="كيف تُفتح منتجات البيع" keys={["saleStart", "saleLayout", "saleQuick", "saleAvailable"]}>
      <View style={{ gap: 8 }}>
        <Pick k="saleStart" label="أول ما يظهر" items={[{ key: "catalog", label: "التصنيفات" }, { key: "fav", label: "المفضّلة" }, { key: "recent", label: "الأخيرة" }]} />
        <Pick k="saleLayout" label="الشكل" items={[{ key: "list", label: "قائمة" }, { key: "grid", label: "شبكة" }]} />
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ marginVertical: 12 }}>
        {grid ? <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 10 }}>{shown.slice(0, 4).map((name) => <Ground key={name} style={{ flexGrow: 1, flexBasis: 130, padding: 12, gap: 10 }}><IconTile icon="box" /><View style={[line, { gap: 8, minHeight: 40 }]}><L weight={600} style={{ flex: 1 }} numberOfLines={2}>{name}</L>{add(name)}</View></Ground>)}</View>
          : <Ground style={{ paddingVertical: 5 }}>{shown.slice(0, 3).map((name) => <View key={name} style={[line, { gap: 13, minHeight: 58, paddingHorizontal: 14 }]}><IconTile icon="box" /><L weight={600} style={{ flex: 1 }}>{name}</L>{add(name)}</View>)}</Ground>}
      </View>
      <Rows ground>
        <Toggle k="saleQuick" title="أضف بلمسة" note={draft.saleQuick ? "لمسة واحدة تضيف قطعة" : "تراجع السعر والكمية قبل الإضافة"} />
        <Toggle k="saleAvailable" title="أخفِ النافد" />
      </Rows>
    </Block>
  );
}
function Again() {
  const { draft } = useDesk();
  return <Block><Rows ground><Toggle k="saleAgain" title="ابدأ بيعاً آخر بعد كل بيع" note={draft.saleAgain ? "بعد إنشاء البيع تعود إلى المنتجات" : "بعد إنشاء البيع يُفتح طلبه"} /></Rows></Block>;
}

/* ───────── الخصوصية والقفل ───────── */
function Amounts() {
  const { draft, currency } = useDesk(), c = useLeaf();
  return (
    <Block>
      <View accessible accessibilityLabel="مثال: عهدة التوصيل" style={[line, { justifyContent: "space-between", flexWrap: "wrap", columnGap: 12, minHeight: 48, paddingHorizontal: 4 }]}><L color={c.muted}>عهدة التوصيل</L><Amount value={184500} currency={currency} size={20} hidden={draft.hideBalance} /></View>
      <Rows ground><Toggle k="hideBalance" title="إخفاء المبالغ على الشاشة" note="تظهر نقاط بدل الأرصدة والمبالغ في القوائم" /></Rows>
    </Block>
  );
}
function Notices() {
  const { draft, currency } = useDesk(), c = useLeaf(), off = draft.hideNotificationAmounts;
  return (
    <Block>
      <View accessible accessibilityLabel={`مثال لإشعار: قبلت الإدارة دفعتك، ${off ? "المبلغ مخفي" : money(20000, currency)}`} style={{ marginBottom: 8 }}>
        <Ground style={[line, { gap: 12, minHeight: 70, paddingVertical: 12, paddingHorizontal: 14 }]}>
          <IconTile icon="wallet" />
          <View style={{ flex: 1, minWidth: 0 }}><L weight={700}>قبلت الإدارة دفعتك</L><L size={13} color={c.muted}>الدفعة 12 بقيمة {off ? "••••" : money(20000, currency)}</L></View>
          <L size={13} color={c.muted} style={{ alignSelf: "flex-start" }}>الآن</L>
        </Ground>
      </View>
      <Rows ground><Toggle k="hideNotificationAmounts" title="إخفاء المبالغ في الإشعارات" note={off ? "لا يقرأها من يرى شاشة القفل" : "يقرأها من يرى شاشة القفل"} /></Rows>
    </Block>
  );
}
function Lock() {
  const { lock } = useDesk(), [busy, setBusy] = useState(false);
  if (!lock) return <Block><Note icon="lock" title="القفل بالبصمة غير متاح على هذا الهاتف">يحتاج بصمة أو قفل شاشة مسجّلاً في إعدادات الهاتف.</Note></Block>;
  return (
    <Block note="على هذا الهاتف فقط، وتُلغى عند الخروج أو تغيّر البصمات. تُطبَّق فوراً.">
      <Rows ground>
        <Row testID="pref-biometric" title="الدخول بالبصمة" label="الدخول بالبصمة على هذا الجهاز" note="يُقفل وحده بعد 5 دقائق خارج التطبيق" mark="switch" on={lock.on} disabled={busy} onPress={() => { setBusy(true); void lock.turn(!lock.on).finally(() => setBusy(false)); }} />
        {lock.on && <Row icon="lock" title="اقفل الآن" onPress={lock.now} />}
      </Rows>
    </Block>
  );
}
/** What this phone alone keeps, and where the phone's own permissions stand. */
export function PhoneKeeps() {
  const { onPermissions } = useDesk();
  return (
    <>
      <Block title="ما يحفظه هذا الهاتف" note="تُمحى كلها عند الخروج.">
        <Facts items={[{ label: "نسخة الطلبات للقراءة دون اتصال", value: "4 ساعات", words: true }, { label: "علامات التجهيز وملاحظات لم تُحفظ", value: "حتى تنتهي", words: true }, { label: "كلمة المرور", value: "لا تُحفظ", words: true }]} />
      </Block>
      <Rows><Row icon="shield" title="أذونات الهاتف" note="الإشعارات والكاميرا والموقع" onPress={onPermissions} /></Rows>
    </>
  );
}

const parts: Record<string, React.ComponentType<{ solo?: boolean }>> = {
  theme: Theme, font: Font, motion: Motion, haptics: Vibration, sounds: Sounds, density: Density, shows: Shows, swipe: Swipe, hand: Hand, quick: Quick, lenses: Lenses, askPlan: AskPlan, reorder: ByHand,
  hold: Hold, basket: Basket, count: Counted, scan: Scan, templates: TemplatesBlock, level: LevelBlock, hours: HoursBlock, profit: Profit, shelf: Shelf, again: Again, home: NavHome, bar: NavBar, shape: NavShape,
  amounts: Amounts, notices: Notices, lock: Lock,
};
/** The control that answers a setting (domain/settings), alone in a search or on its page. */
export function SettingBlock({ id, solo }: { id: string; solo?: boolean }) {
  const Part = parts[id];
  return Part ? <Part solo={solo} /> : null;
}
