import React, { useEffect, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { ChevronLeft, ChevronRight, Circle, CircleCheck, EyeOff, FlipHorizontal2, RotateCcw } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { StageRise } from "@naturecare/ui/src/HeroStage";
import { StageRing, StageRoll } from "@naturecare/ui/src/StageFigures";
import { withAlpha } from "@naturecare/ui";
import { usePalette, useTextScale } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { font } from "../../design/tokens";
import { formatAmount, formatMoney } from "../../design/format";
import { JasmineIcon } from "../../design/JasmineIcon";
import { Txt } from "../../design/kit";
import { firstName, greetingOf } from "../storefront/homeStage";
import type { StageActions, StageData } from "../storefront/StagePanels";
import { rtlRow } from "../storefront/controls";
import { projected, type DaySummary } from "./day";

export type DaySheet = "sales" | "active" | "delivered" | "goal";
export type Roll = "still" | "default" | "brisk" | "meter" | "polished";
export const gold = "#ffe09f";
type Props = {
  data: StageData; day: DaySummary; actions: StageActions;
  show: (key: DaySheet) => void; turned: boolean; turn: (show: boolean) => void;
  width: number; roll: Roll; drum: boolean;
};
export function money(value: number | null, hidden: boolean) {
  return hidden ? "••••" : value == null ? "غير متاح" : formatMoney(value);
}

function Counter({ value, width, roll, drum, hidden }: { value: number | null; width: number; roll: Roll; drum: boolean; hidden: boolean }) {
  const color = usePalette(), scale = useTextScale();
  const digits = value != null && !hidden ? formatAmount(value).length : 4;
  const slot = Math.floor((width - 39) / (digits * scale * (drum ? .92 : .68)));
  // The pump wheels are unsigned. A negative correction or long amount must be visible exactly as posted.
  if (value == null || value < 0 || slot < 14) return <Txt kind="heading" tone="onHero" numberOfLines={1} adjustsFontSizeToFit>{money(value, hidden)}</Txt>;
  return <View style={s.inline}>
    {!hidden && <Txt kind="small" style={s.gold}>ل.س</Txt>}
    <StageRoll value={value} currency={false} hidden={hidden} color={color.onHero} size={Math.min(27, slot)}
      pace={roll === "meter" || roll === "brisk" ? roll : "default"} still={roll === "still"}
      drum={drum} shade={color.heroFrom} accessibilityLabel={money(value, hidden)} />
  </View>;
}

function Projection({ day, turn, data, show, width, roll, drum }: Props) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [page, setPage] = useState(0);
  const color = usePalette();
  const perRow = data.roomy ? 4 : 3;
  const size = perRow * 2;
  const pages = Math.ceil(day.eligible.length / size);
  const at = Math.max(0, Math.min(pages - 1, page));
  const lines = day.eligible.slice(at * size, (at + 1) * size);
  function toggle(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  return <View testID="home-projection" style={s.projection}>
    <View style={s.space}>
      <Txt numberOfLines={1} tone="onHero" style={[s.bold, s.shrink]}>لو تمّ التسليم اليوم</Txt>
      <Pressable accessibilityRole="button" hitSlop={4} style={({ pressed }) => [s.back, pressed && s.down]} onPress={() => turn(false)}>
        <RotateCcw size={16} color={gold} /><Txt kind="small" style={s.gold}>رجوع</Txt>
      </Pressable>
    </View>
    <View style={s.space}>
      <Counter value={projected(day, selected)} width={width * .65} roll={roll} drum={drum} hidden={data.hidden} />
      <Txt kind="small" tone="onHero" style={s.shrink}>تقدير فقط</Txt>
    </View>
    <View style={s.grid}>
      {lines.map(({ order, amount }) => {
        const picked = selected.has(order.id), Tick = picked ? CircleCheck : Circle;
        const name = firstName(order.customer_name);
        return <Pressable key={order.id} accessibilityRole="checkbox" accessibilityState={{ checked: picked }} aria-checked={picked}
          accessibilityLabel={order.customer_name + "، طلب " + order.order_no + "، " + money(amount, data.hidden)}
          onPress={() => toggle(order.id)}
          style={({ pressed }) => [s.option, { width: perRow === 4 ? "23.6%" : "31.7%", borderColor: picked ? gold : withAlpha(color.onHero, .26),
            backgroundColor: picked ? withAlpha(gold, .19) : withAlpha(color.onHero, .04) }, pressed && s.down]}>
          <View style={s.inline}><Tick size={14} color={picked ? gold : color.onHero} />
            <Txt kind="caption" tone="onHero" numberOfLines={1} style={[s.small, s.shrink]}>{name}</Txt>
          </View>
          <Txt kind="caption" tone="onHero" numberOfLines={1} style={s.small}>#{order.order_no}</Txt>
          <Txt kind="caption" tone="onHero" numberOfLines={1} adjustsFontSizeToFit style={[s.small, s.bold]}>{data.hidden ? "••••" : formatAmount(amount)}</Txt>
        </Pressable>;
      })}
      {!lines.length && <Txt kind="small" tone="onHero">لا توجد طلبات جارية للتقدير.</Txt>}
    </View>
    <View style={s.space}>
      {pages > 1 ? <View style={s.inline}>
        <Pressable accessibilityRole="button" accessibilityLabel="الطلبات السابقة" style={({ pressed }) => [s.page, pressed && s.down]} onPress={() => setPage((at + pages - 1) % pages)}><ChevronRight size={20} color={gold} /></Pressable>
        <Txt kind="small" tone="onHero">{at + 1} من {pages}</Txt>
        <Pressable accessibilityRole="button" accessibilityLabel="الطلبات التالية" style={({ pressed }) => [s.page, pressed && s.down]} onPress={() => setPage((at + 1) % pages)}><ChevronLeft size={20} color={gold} /></Pressable>
      </View> : <Txt numberOfLines={1} tone="onHero" kind="small" style={s.shrink}>المسجّل يبقى {money(day.recorded, data.hidden)}</Txt>}
      <Pressable accessibilityRole="button" style={({ pressed }) => [s.back, pressed && s.down]} onPress={() => show("sales")}>
        <Txt kind="small" style={s.gold}>تفصيل الأرباح</Txt><ChevronLeft size={16} color={gold} />
      </Pressable>
    </View>
  </View>;
}

function Front({ day, actions, turn, data, show, width, roll, drum }: Props) {
  const color = usePalette();
  const art = Math.min(data.roomy ? 152 : 126, Math.floor(width * .42));
  const plan = day.pace;
  const single = { color: color.onHero, fontFamily: font.bold };
  const name = firstName(data.profile.name) || "بكِ";
  const welcome = "أهلاً " + name;
  const toggle = () => day.recorded == null || !day.eligible.length ? show("sales") : turn(true);
  const projection = day.recorded != null && day.eligible.length > 0;
  const goldLine = withAlpha(color.onHero, .18);
  return <>
    <View style={s.top}>
      <View style={[s.text, { paddingRight: data.roomy ? 17 : 11 }]}>
        <StageRise><Txt kind="heading" accessibilityRole="header" accessibilityLabel={welcome}
          style={[single, !data.roomy && { fontSize: 18 }]} numberOfLines={1}>
          {data.layout.cards.length ? greetingOf(data.now) + "، " + name : welcome}
        </Txt></StageRise>
        <StageRise order={1} style={s.inline}>
          <Txt kind="small" numberOfLines={1} tone="onHero" style={s.shrink}>ربح اليوم المسجّل</Txt>
          {actions.toggleHidden && <Pressable accessibilityRole="button" style={({ pressed }) => [s.eye, pressed && s.down]} hitSlop={4}
            accessibilityLabel={data.hidden ? "إظهار المبالغ" : "إخفاء المبالغ"} onPress={actions.toggleHidden}>
            {data.hidden ? <EyeOff size={19} color={gold} /> : <JasmineIcon name="eye" size={23} />}
          </Pressable>}
        </StageRise>
        <StageRise order={2}>
          <Pressable accessibilityRole="button" style={({ pressed }) => [s.counter, pressed && s.down]} accessibilityLabel={"تفاصيل ربح اليوم، " + money(day.recorded, data.hidden)} onPress={() => show("sales")}>
            <Counter value={day.recorded} width={width - art - 15} roll={roll} drum={drum} hidden={data.hidden} />
          </Pressable>
        </StageRise>
        <StageRise order={3}>
          <Pressable accessibilityRole="button" style={({ pressed }) => [s.back, pressed && s.down]} onPress={toggle}>
            <Txt style={[s.gold, s.shrink]} kind="small" numberOfLines={1} adjustsFontSizeToFit>{money(day.expected, data.hidden)} متوقّع</Txt><ChevronLeft color={gold} size={15} />
          </Pressable>
        </StageRise>
      </View>
      <View style={[s.art, { width: art }]}>
        <View pointerEvents="none" style={[s.photo, { width: art, height: art }, Platform.OS === "web" && ({maskImage:"radial-gradient(ellipse 67% 66% at 44% 44%, black 54%, transparent 84%)"} as ViewStyle)]}>
          {/* Upper-left quarter of the approved four-panel atlas. Fade both edges into the selected palette. */}
          <Image source={require("../../../assets/jasmine/home/stage.webp")} resizeMode="stretch" accessible={false}
            style={{ width: art * 2, height: art * 2 }} fadeDuration={0} />
          <LinearGradient colors={[withAlpha(color.heroFrom, 0), withAlpha(color.heroFrom, 0), color.heroFrom]} locations={[0,.71,1]} start={{ x: 0, y: .5 }} end={{ x: 1, y: .5 }} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={[withAlpha(color.heroFrom, 0), withAlpha(color.heroFrom, 0), color.heroFrom]} locations={[0,.69,1]} start={{ x: .5, y: 0 }} end={{ x: .5, y: 1 }} style={StyleSheet.absoluteFill} />
        </View>
        <Pressable accessibilityRole="button" onPress={toggle} style={({ pressed }) => [s.calculate, pressed && s.down]}>
          {data.roomy && <FlipHorizontal2 size={15} color={gold} />}
          <Txt kind="small" numberOfLines={1} adjustsFontSizeToFit style={[s.gold, s.shrink]}>{projection ? "احسبي المتوقّع" : "تفصيل الأرباح"}</Txt>
        </Pressable>
      </View>
    </View>
    <StageRise order={3} style={[s.stats, { borderTopColor: goldLine }]}>
      <Pressable accessibilityRole="button" onPress={() => show("active")} style={({ pressed }) => [s.stat, pressed && s.down]}>
        <Txt style={s.gold}>{day.moving.length}</Txt><Txt kind="caption" tone="onHero" numberOfLines={1}>قيد التنفيذ</Txt>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => show("delivered")} style={({ pressed }) => [s.stat, { borderColor: goldLine, borderLeftWidth: .5, borderRightWidth: .5 }, pressed && s.down]}>
        <Txt style={s.gold}>{day.delivered.length}</Txt><Txt kind="caption" tone="onHero" numberOfLines={1}>سُلّم اليوم</Txt>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => plan ? show("goal") : actions.customize?.()} style={({ pressed }) => [s.stat, pressed && s.down]}>
        {plan ? <View style={s.inline}>
          <Txt style={[s.gold, s.shrink, { writingDirection: "ltr" }]} adjustsFontSizeToFit numberOfLines={1}>{plan.delivered} / {plan.goal}</Txt>
          <StageRing size={22} stroke={3} color={gold} value={plan.share}><JasmineIcon name="leaf" size={12} /></StageRing>
        </View> : <JasmineIcon name="target" size={24} />}
        <Txt numberOfLines={1} kind="caption" tone="onHero">{plan ? "هدف الشهر" : "تحديد هدفي"}</Txt>
      </Pressable>
    </StageRise>
  </>;
}

export function Today(props: Props) {
  const { turned } = props;
  const reduce = useReducedMotionSetting();
  const progress = useSharedValue(turned ? 1 : 0);
  useEffect(() => {
    progress.set(reduce ? Number(turned) : withTiming(Number(turned), { duration: 390, easing: Easing.out(Easing.cubic) }));
  }, [progress, reduce, turned]);
  const face = useAnimatedStyle(() => {
    const diff = progress.get() - Number(turned);
    return { opacity: 1 - .68 * Math.abs(diff), transform: [{ perspective: 900 }, { rotateY: diff * 66 + "deg" }] };
  });
  return <Animated.View style={[s.body, face]}>{turned ? <Projection {...props} /> : <Front {...props} />}</Animated.View>;
}

const s = StyleSheet.create({
  body: { flex: 1, overflow: "hidden" },
  top: { flexDirection: "row-reverse", flex: 1 },
  text: { flex: 1, minWidth: 0, justifyContent: "space-evenly", paddingTop: 6, paddingBottom: 6 },
  inline: { ...rtlRow, gap: 3, justifyContent: "flex-start" },
  back: { ...rtlRow, minHeight: 44, marginVertical: -3, gap: 3 },
  eye: { width: 44, minHeight: 44, marginVertical: -6, alignItems: "center", justifyContent: "center" },
  counter: { minHeight: 44, marginVertical: -2.5, justifyContent: "center" },
  gold: { color: gold, fontFamily: font.bold },
  bold: { fontFamily: font.bold }, shrink: { flexShrink: 1, minWidth: 0 },
  stats: { ...rtlRow, paddingVertical: 8, minHeight: 64, borderTopWidth: 1, backgroundColor: "rgba(15,38,29,.35)" },
  stat: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center", gap: 1, minHeight: 44 },
  down: { opacity: .8, transform: [{ scale: .96 }] },
  art: { alignItems: "center", justifyContent: "flex-end" },
  photo: { position: "absolute", top: 0, left: 0, overflow: "hidden", direction: "ltr" },
  calculate: { ...rtlRow, justifyContent: "center", paddingHorizontal: 4, minHeight: 44, gap: 4 },
  projection: { flex: 1, paddingHorizontal: 12, paddingVertical: 6, justifyContent: "space-between" },
  small: { fontSize: 11, lineHeight: 16 },
  space: { ...rtlRow, justifyContent: "space-between", gap: 3 },
  grid: { ...rtlRow, flexWrap: "wrap", gap: 4 },
  option: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 13, padding: 3, minHeight: 58 },
  page: { width: 44, alignItems: "center", justifyContent: "center", minHeight: 44, marginVertical: -2 },
});
