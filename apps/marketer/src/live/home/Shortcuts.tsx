import React, { useEffect, useState, type ReactNode } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { Platform, Pressable, View, StyleSheet } from "react-native";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react-native";
import { Landing } from "@naturecare/ui";
import { JasmineIcon } from "../../design/JasmineIcon";
import { Button, Txt } from "../../design/kit";
import { usePalette, useTextScale } from "../../design/Theme";
import { font } from "../../design/tokens";
import { rtlRow, Sheet } from "../storefront/controls";
import { firstName, repeatCandidate } from "../storefront/homeStage";
import { tasksCount } from "../storefront/orderToolbar";
import { trackingPresentation } from "../storefront/orderTracking";
import type { StageActions, StageData } from "../storefront/StagePanels";

type Mark = React.ComponentProps<typeof JasmineIcon>["name"];
export function HomeLine({ name, title, detail, onPress, selected }: {
  name: Mark; title: string; detail?: string; onPress: () => void; selected?: boolean;
}) {
  const color = usePalette();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} aria-pressed={selected}
    onPress={onPress} style={({ pressed }) => [s.row, { borderColor: color.line, backgroundColor: selected ? color.brandSoft : color.surface }, pressed && s.down]}>
    <JasmineIcon name={name} size={34} />
    <View style={s.fill}>
      <Txt style={s.bold}>{title}</Txt>
      {!!detail && <Txt kind="small" tone="soft">{detail}</Txt>}
    </View>
    <ChevronLeft size={17} color={color.brand} />
  </Pressable>;
}

type Summary = { name: Mark; title: string; detail?: string };
function taskSummary(node: ReactNode): Summary {
  // The actual card remains mounted when expanded. Keep its confirmation, validation, pricing and contact handlers.
  const p = React.isValidElement<{ order?: StageData["orders"][number]; request?: { customer_name: string; order_no: number }; title?: string; body?: string }>(node)
    ? node.props : {};
  if (p.request) return { name: "calc", title: "بانتظار تسعيرك", detail: "طلب " + p.request.order_no + " · " + p.request.customer_name };
  if (p.order) return { name: "phone", title: firstName(p.order.customer_name) + " لم تردّ", detail: "طلب " + p.order.order_no + " · متابعة التوصيل" };
  return { name: p.title ? "bell" : "phone", title: p.title || "متابعة التوصيل", detail: p.body || "راجعي تفاصيل الطلب" };
}

// Synthetic Android journey only. Keep Pressable's responder, timing and hit
// area untouched. Never print the task key, description, order or account.
function TaskTrace({ picked, expanded }: { picked?: string; expanded: boolean }) {
  useEffect(() => {
    console.info("[task-touch]", "mount");
    return () => { console.info("[task-touch]", "unmount"); };
  }, []);
  useEffect(() => { console.info("[task-touch]", picked == null ? "cleared" : "picked", expanded ? "expanded" : "collapsed"); }, [picked, expanded]);
  return null;
}

export function TodayTasks({ node, count, index, size, change, open }: {
  node: ReactNode; count: number; index: number; size: number; change: (by: number) => void; open: () => void;
}) {
  const [picked, setPicked] = useState<string>();
  const key = String(React.isValidElement(node) ? node.key ?? index : index);
  const expanded = key === picked;
  const color = usePalette();
  const large = useTextScale() > 1;
  const info = taskSummary(node);
  const Disclosure = expanded ? ChevronUp : ChevronDown;
  return <View>
    <View style={s.summary}>
      {node != null && <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded}
        {...(process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" && Platform.OS === "android" ? {
          onTouchStart: () => console.info("[task-touch]", "start"),
          onPressIn: () => console.info("[task-touch]", "pressIn"),
          onTouchEnd: () => console.info("[task-touch]", "end"),
          onTouchCancel: () => console.info("[task-touch]", "cancel"),
          onPressOut: () => console.info("[task-touch]", "pressOut"),
        } : {})}
        accessibilityLabel={info.title + (info.detail ? "، " + info.detail : "")} accessibilityHint={expanded ? "طيّ التفاصيل" : "عرض تفاصيل المهمة وإجراءاتها"}
        onLongPress={open}
        onPress={() => {
          if (process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" && Platform.OS === "android") console.info("[task-touch]", "press");
          setPicked(expanded ? undefined : key);
        }} style={({ pressed }) => [s.task, pressed && s.down]}>
        <JasmineIcon name={info.name} size={32} />
        <View style={s.fill}>
          <Txt accessibilityRole="header" accessibilityLabel="بحاجة لتصرّفك" numberOfLines={2} style={s.bold}>{info.title}</Txt>
          <Txt kind="caption" numberOfLines={large ? 4 : 2} tone="soft">{info.detail}</Txt>
        </View>
        <Disclosure size={17} color={color.brand} />
      </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel={tasksCount(count) + " بحاجة لتصرّفك، كل المهام"} onPress={open}
        style={({ pressed }) => [s.all, { borderColor: color.line, borderRightWidth: node == null ? 0 : 1 }, pressed && s.down]}>
        <View style={s.inline}><Txt tone="brand" style={s.bold}>{count}</Txt><JasmineIcon name="clipboard" size={21} /></View>
        <Txt kind="small" tone="brand" style={s.bold}>كل المهام</Txt>
      </Pressable>
      {size > 1 && <Pressable accessibilityRole="button" accessibilityLabel="المهمة التالية" style={({ pressed }) => [s.arrow, pressed && s.down]} onPress={() => change(1)}>
        <ChevronLeft size={19} color={color.brand} />
      </Pressable>}
    </View>
    {expanded && <Landing from="above">{node}
      {size > 1 && <View style={[s.inline, { justifyContent: "space-between" }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="المهمة السابقة" style={({ pressed }) => [s.arrow, pressed && s.down]} onPress={() => change(-1)}>
          <ChevronRight size={19} color={color.brand} />
        </Pressable>
        <Txt kind="small" tone="soft">المهمة {index + 1} من {size}</Txt>
      </View>}
    </Landing>}
    {process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" && Platform.OS === "android" &&
      <TaskTrace picked={picked} expanded={expanded} />}
  </View>;
}

export function HomeShortcuts({ openPlus, openTeam, plus, team, actions, data, onSheet, onJasmineScroll }: {
  openPlus?: () => void; openTeam?: () => void;
  onJasmineScroll?: () => void;
  onSheet: (open: boolean) => void; plus?: ReactNode; team?: ReactNode; actions: StageActions; data: Omit<StageData, "now" | "roomy">;
}) {
  const [sheet, setSheet] = useState<"tracking" | "repeat">();
  useEffect(() => { onSheet(Boolean(sheet)); return () => onSheet(false); }, [sheet, onSheet]);
  const color = usePalette(), scale = useTextScale();
  const title = { fontSize: Math.round(13 * scale), lineHeight: Math.round(21 * scale), textAlign: "center" as const };
  const shortcut = (name: Mark, label: string, onPress: () => void, count = 0) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label + (count ? "، " + count : "")} onPress={onPress}
      style={({ pressed }) => [s.slot, pressed && s.down]}>
      <View style={s.mark}>
        <JasmineIcon name={name} size={48} />
        {count > 0 && <View style={[s.badge, { borderColor: color.ivory }]}><Txt maxFontSizeMultiplier={1.15} style={s.count}>{count > 99 ? "+99" : count}</Txt></View>}
      </View>
      <Txt kind="small" numberOfLines={2} tone="brand" style={[s.bold, title]}>{label}</Txt>
    </Pressable>
  );
  // The floating mark over the slot is the control that screen readers and the keyboard meet. Its word answers a touch
  // too, as the words of the shortcuts beside it do, without a second stop.
  const anchor = (item: ReactNode, label: string, open?: () => void) => item != null && <View style={s.slot}>
    <View style={s.mark}>{item}</View>
    <Pressable testID={item===team?"team-label103":undefined} onPress={open} accessible={false} focusable={false} tabIndex={-1} aria-hidden importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden style={({ pressed }) => [s.word, pressed && s.down]}>
      <Txt kind="small" numberOfLines={2} tone="brand" style={[s.bold, title]}>{label}</Txt>
    </Pressable>
  </View>;
  const close = () => setSheet(undefined);
  const show = (id: string) => { close(); actions.openOrder(id); };
  return <View testID="home-shortcuts" style={s.shortcuts} onLayout={() => onJasmineScroll?.()}>
    {Platform.OS !== "web" && <LinearGradient colors={["#ffffff22", "#ffffff88"]} pointerEvents="none"
      style={[StyleSheet.absoluteFill, {top:-1,bottom:-3,borderRadius:20}]} />}
    {shortcut("wallet", "رصيدي", actions.openWallet)}
    {shortcut("truck", "التوصيل", () => setSheet("tracking"), data.tracking.filter(row => !trackingPresentation(row).terminal).length)}
    {anchor(team, "فريقي", openTeam)}
    {shortcut("repeat", "إعادة طلب", () => setSheet("repeat"))}
    {anchor(plus, "بلاس", openPlus)}
    {sheet && <Sheet title={sheet === "repeat" ? "إعادة الطلب" : "متابعة التوصيل"} onClose={close}>
      {sheet === "tracking" ? <>
        {data.trackingStale && <Txt kind="small" tone="warning">آخر حالة محفوظة، تعذّر التحديث.</Txt>}
        {!data.tracking.length && <Txt tone="soft">لا توجد طلبات للتتبّع حالياً.</Txt>}
        {data.tracking.map(row => {
          const source = data.orders.find(o => o.id === row.id || o.order_no === row.order_no);
          const name = source?.customer_name;
          return <HomeLine key={row.id} name="truck" title={name || "طلب " + row.order_no}
            detail={(name ? "طلب " + row.order_no + " · " : "") + trackingPresentation(row).title} onPress={() => show(source?.id ?? row.id)} />;
        })}
      </> : <Reminder orders={data.orders} show={show} />}
      <Button title="كل طلباتي" variant="secondary" onPress={() => { close(); actions.goOrders(); }} />
    </Sheet>}
  </View>;
}

function Reminder({ orders, show }: { orders: StageData["orders"]; show: (id: string) => void }) {
  const [now] = useState(Date.now);
  const candidate = repeatCandidate(orders, now);
  return <>
    {candidate ? <HomeLine name="repeat" title={candidate.order.customer_name + " · طلب " + candidate.order.order_no}
      detail={candidate.product + " · قبل " + candidate.days + " يوماً"} onPress={() => show(candidate.order.id)} />
      : <Txt tone="soft">لا توجد تذكيرات إعادة طلب اليوم.</Txt>}
    <Txt kind="small" tone="soft">يظهر التذكير بعد 25 إلى 45 يوماً من التسليم، إذا لم يكن للزبونة طلب أحدث.</Txt>
  </>;
}

const s = StyleSheet.create({
  shortcuts: { ...rtlRow, alignItems: "flex-start", marginHorizontal: -5, marginTop: 8, marginBottom: 3 },
  slot: { alignItems: "center", flex: 1, minWidth: 0, gap: 3 },
  mark: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 0, left: -4, backgroundColor: "#ac381b", borderWidth: 1, borderRadius: 12, minWidth: 19, paddingHorizontal: 3 },
  count: { fontSize: 11, lineHeight: 17, fontFamily: font.bold, color: "#fff", textAlign: "center" },
  row: { ...rtlRow, gap: 12, minHeight: 60, borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  fill: { flex: 1, minWidth: 0 }, bold: { fontFamily: font.bold },
  down: { opacity: .77, transform: [{ scale: .96 }] },
  task: { ...rtlRow, gap: 9, flex: 1, minWidth: 0 },
  summary: { ...rtlRow, minHeight: 61, paddingVertical: 6, gap: 6 },
  all: { paddingHorizontal: 7, justifyContent: "center", alignItems: "center", minHeight: 44 },
  word: { alignSelf: "stretch", alignItems: "center" },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  inline: { ...rtlRow, gap: 4 },
});
