// Keep the existing stage engine as the sole owner of touch, release, haptics, pause, reading order and autoplay.
// Only the presentation and the local, read-only worksheets differ in Jasmine.
import React, { createContext, useContext, useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { SalesTrack } from "../home/SalesTrack";
import { HeroStage, type StageControls, type HeroStageProps, type StageTransition } from "@naturecare/ui/src/HeroStage";
import { stageHeight, STAGE_FOOTER } from "@naturecare/ui/src/stage";
import { PumpCounter } from "@naturecare/ui/src/PumpCounter";
import { JasmineIcon, type JasmineMark } from "../../design/JasmineIcon";
import { usePalette, useTextScale, useThemeName } from "../../design/Theme";
import { font } from "../../design/tokens";
import { columnWidth } from "../../design/webColumn";
import { Button, Txt } from "../../design/kit";
import { useReducedMotionSetting } from "../../design/motion";
import { SteadyWhilePressed, usePressHeld } from "../SteadyWhilePressed";
import { rtlRow, Sheet } from "../storefront/controls";
import { readHomeMotion, type HomeMotion } from "../storefront/preferences";
import { homeCardTitles, type PersonalCard } from "../storefront/personalHome";
import type { BuiltPanel, StageActions, StageData } from "../storefront/StagePanels";
import { HomeLine } from "./Shortcuts";
import { DayDetails } from "./DayDetails";
import { Today, type DaySheet, type Roll } from "./Today";
import { daySummary } from "./day";

const panelMarks: Record<PersonalCard, JasmineMark> = {
  tracking: "truck", orders: "order", sales: "chart", goal: "target", balance: "wallet", points: "medal", rewards: "gift",
  campaigns: "megaphone", deals: "tag", pickup: "cash", bestseller: "crown", repeat: "repeat", occasion: "jasmine", invest: "chart", arrivals: "bag",
};
const short: Record<PersonalCard, string> = {
  tracking: "التوصيل", orders: "طلباتي", sales: "مبيعاتي", goal: "هدفي", balance: "رصيدي", points: "نقاطي", rewards: "المكافآت",
  campaigns: "الحملات", deals: "العروض", pickup: "القبض", bestseller: "الأكثر مبيعاً", repeat: "إعادة طلب", occasion: "المناسبات", invest: "استثماري", arrivals: "وصل حديثاً",
};
function info(panel: BuiltPanel) {
  const key = panel.key as PersonalCard;
  if (panel.key === "welcome") return { name: "يومي", title: "يومي", icon: "jasmine" as const };
  if (Object.hasOwn(panelMarks, key)) return { name: short[key], title: homeCardTitles[key], icon: panelMarks[key] };
  if (panel.key.startsWith("product:")) return { name: "الكتالوج", title: panel.label ?? "من الكتالوج", icon: "bag" as const };
  return { name: "إعلان", title: panel.label ?? "من NatureCare", icon: "megaphone" as const };
}
type Face = { icon: JasmineMark; roll: Roll; drum: boolean; show: (key: DaySheet) => void };
const PanelContext = createContext<Face | null>(null);
export const useHomeFace = () => useContext(PanelContext);

function ControlStrip({ controls, panel, open, canPlay }: {
  controls: StageControls; panel: BuiltPanel; open: (what: "index" | "motion") => void; canPlay: boolean;
}) {
  const { index, count, paused, progress, onStep, onPause } = controls;
  const { name, title } = info(panel);
  const color = usePalette();
  const progressStyle = useAnimatedStyle(() => ({ width: `${100 * (index + (canPlay ? progress.get() : 1)) / count}%` }));
  const Playback = paused ? Play : Pause;
  const key = ({ pressed }: { pressed: boolean }) => [s.tap, pressed && [s.down, { backgroundColor: color.brandSoft }]];
  return <View style={s.footer}>
    {count > 1 && <Pressable style={({ pressed }) => key({ pressed })} accessibilityRole="button" accessibilityLabel="البطاقة السابقة" onPress={() => onStep(-1)}>
      <ChevronRight size={20} color={color.brand} />
    </Pressable>}
    <Pressable accessibilityRole="button" accessibilityLabel={"فهرس البطاقات، " + title + "، البطاقة " + (index + 1) + " من " + count}
      onPress={() => open("index")} style={({ pressed }) => [s.index, pressed && s.down]}>
      <JasmineIcon name="grid" size={18} />
      <Txt kind="small" numberOfLines={1} tone="brand" style={[s.strong, s.shrink]}>{name}</Txt>
      <Txt kind="caption" tone="soft" numeric numberOfLines={1} style={{ writingDirection: "ltr" }}>{index + 1} / {count}</Txt>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={"البطاقة " + (index + 1) + " من " + count}
        accessibilityValue={{ min: 1, max: count, now: index + 1 }} style={[s.timeline, { backgroundColor: color.line }]}>
        <Animated.View style={[progressStyle, { backgroundColor: color.brand, height: 2 }]} />
      </View>
    </Pressable>
    {count > 1 && <Pressable style={({ pressed }) => key({ pressed })} accessibilityRole="button" accessibilityLabel="البطاقة التالية" onPress={() => onStep(1)}>
      <ChevronLeft color={color.brand} size={20} />
    </Pressable>}
    <Pressable accessibilityRole="button" accessibilityLabel="حركة البطاقات والعدّاد" onPress={() => open("motion")} style={({ pressed }) => key({ pressed })}>
      <JasmineIcon name="audio" size={24} />
    </Pressable>
    {canPlay && count > 1 && <Pressable style={({ pressed }) => key({ pressed })} accessibilityRole="button"
      accessibilityLabel={paused ? "تشغيل التنقل التلقائي" : "إيقاف التنقل التلقائي"} onPress={onPause}>
      <Playback size={17} color={color.brand} />
    </Pressable>}
  </View>;
}

const transitions: [StageTransition, string][] = [["leaf", "تقليب"], ["slide", "انزلاق"], ["dissolve", "تلاشٍ"], ["original", "الأصلية"]];
const rolls: [Roll, string][] = [["default", "الأصلية"], ["brisk", "السريعة"], ["meter", "الكازية"], ["polished", "المصقولة"], ["still", "ثابتة"]];
function Options<T extends string>({ choices, current, select }: { choices: [T, string][]; current: T; select: (chosen: T) => void }) {
  const color = usePalette();
  return <View style={s.options}>{choices.map(([id, text]) =>
    <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: current === id }} aria-checked={current === id}
      style={({ pressed }) => [s.choice, { backgroundColor: id === current ? color.brand : color.brandSoft }, pressed && s.down]} onPress={() => select(id)}>
      <Txt kind="small" tone={id === current ? "onBrand" : "brand"} style={s.strong}>{text}</Txt>
    </Pressable>)}</View>;
}

const defaultMotion = readHomeMotion();
type Props = Omit<HeroStageProps, "panels" | "footer" | "transition"> & {
  panels: BuiltPanel[]; data: StageData; actions: StageActions;
};
export function JasmineStage({ panels, data, actions, index, autoplay, onStep, ...stage }: Props) {
  const color = usePalette(), theme = useThemeName(), textScale = useTextScale();
  const { width: viewportWidth, fontScale } = useWindowDimensions();
  const width = columnWidth(viewportWidth, Platform.OS) - 32;
  const [sheet, setSheet] = useState<DaySheet | "index" | "motion">();
  const { transition, roll, drum } = actions.motion?.value ?? defaultMotion;
  const setMotion = (change: Partial<HomeMotion>) => actions.motion?.save({ transition, roll, drum, ...change });
  const [turned, turn] = useState(false);
  const reduced = useReducedMotionSetting();
  const pressHeld = usePressHeld();
  const welcome = panels[index]?.id === "welcome";
  if (!welcome && turned) turn(false);
  const goal = data.layout.cards.includes("goal") ? data.layout.goal : null;
  const day = useMemo(() => daySummary(data.orders, data.wallet, goal, data.now), [data.orders, data.wallet, goal, data.now]);
  const populated = !!(data.orders.length || day.credits.length);
  const projecting = turned && populated && welcome;
  const close = () => setSheet(undefined);
  const customize = actions.customize && (() => { close(); actions.customize?.(); });
  const height = stageHeight(Math.max(340, width), textScale * Math.min(1.6, fontScale)) + STAGE_FOOTER
    + (projecting ? 45 : 2);
  const decorated = panels.map(panel => {
    const icon = info(panel).icon;
    const first = panel.id === "welcome" && populated;
    const family = theme === "nature" ? (
      ["rewards", "occasion", "campaigns"].includes(panel.key) ? ["#804e3e", "#362025"] as const :
        ["tracking", "sales", "orders"].includes(panel.key) ? ["#145853", "#062d29"] as const :
          ["#196645", "#052b20"] as const
    ) : [color.heroTo, color.heroFrom] as const;
    return {
      ...panel,
      backdrop: panel.backdrop ?? <LinearGradient colors={first ? [family[0], color.heroFrom] : family} start={{ x: 1, y: 0 }} end={first ? { x: .46, y: 0 } : { x: .38, y: 1 }} style={StyleSheet.absoluteFill}>
        {!first && <JasmineIcon name={icon} size={173} style={s.watermark} />}
      </LinearGradient>,
      render: first ? () => <Today day={day} data={data} actions={actions} width={width} turned={turned} turn={turn} show={setSheet} roll={roll} drum={drum} />
        : () => <PanelContext.Provider value={{ icon, roll, drum, show: setSheet }}><View style={s.fill}>{panel.render()}</View></PanelContext.Provider>,
    };
  });
  return <>
    <HeroStage track={SalesTrack} {...stage} index={index} panels={decorated} height={height} transition={transition}
      autoplay={autoplay && !sheet && !projecting} onStep={onStep}
      footer={controls => <ControlStrip controls={controls} panel={panels[index]} open={setSheet} canPlay={autoplay && !projecting} />} />
    {sheet === "index" ? <Sheet title="فهرس البطاقات" onClose={close}>
      {customize && <Button title="تخصيص بطاقات الرئيسية" variant="secondary" onPress={customize} />}
      {/* A late answer adds or drops cards: while she is pressing, the rows wait, so the one under her finger stays and
          opens its own card. A held row still turns by the list it was drawn from, so the card is the one she pressed. */}
      <SteadyWhilePressed held={pressHeld}>
        {panels.map((panel, i) => {
          const { title, icon } = info(panel);
          return <HomeLine key={panel.id} name={icon} selected={index === i} title={title}
            onPress={() => { close(); if (index !== i) onStep(i - index, "button"); }} />;
        })}
      </SteadyWhilePressed>
    </Sheet> : sheet === "motion" ? <Sheet title="حركة البطاقات والعدّاد" onClose={close}>
      {reduced && <Txt kind="small" tone="soft">تقليل الحركة مفعّل على جهازك.</Txt>}
      <Txt style={s.strong}>انتقال البطاقات</Txt>
      <Options choices={transitions} current={transition} select={(transition) => setMotion({ transition })} />
      <Txt style={s.strong}>حركة العدّاد</Txt>
      <Options choices={rolls} current={roll} select={(roll) => setMotion({ roll })} />
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: drum }} aria-checked={drum} onPress={() => setMotion({ drum: !drum })}
        style={({ pressed }) => [s.sample, { backgroundColor: color.heroFrom }, pressed && s.down]}>
        <Txt tone="onHero" kind="small">البكرات {drum ? "مفعّلة" : "متوقّفة"}</Txt>
        <PumpCounter hidden={data.hidden} value={Math.max(0, day.recorded ?? 0)} color={color.onHero} size={16} drum={drum}
          pace={roll === "brisk" || roll === "meter" ? roll : "default"} shade={color.heroFrom} still={roll === "still"} />
      </Pressable>
      <Button title="تم" onPress={close} />
    </Sheet> : sheet && <DayDetails close={close} day={day} hidden={data.hidden} sheet={sheet} actions={actions} />}
  </>;
}

const s = StyleSheet.create({
  footer: { ...rtlRow, height: STAGE_FOOTER },
  tap: { width: 44, height: STAGE_FOOTER, justifyContent: "center", alignItems: "center", borderRadius: 22 },
  index: { ...rtlRow, flex: 1, minWidth: 0, justifyContent: "center", gap: 5, height: STAGE_FOOTER },
  timeline: { position: "absolute", bottom: 4, right: "20%", width: "60%", height: 2, alignItems: "flex-end" },
  strong: { fontFamily: font.bold }, shrink: { minWidth: 0, flexShrink: 1 }, down: { opacity: .74, transform: [{ scale: .95 }] },
  fill: { flex: 1, paddingBottom: 14 }, watermark: { opacity: .125, position: "absolute", left: -23, bottom: -24 },
  options: { ...rtlRow, gap: 6, flexWrap: "wrap" },
  choice: { minHeight: 44, justifyContent: "center", paddingHorizontal: 15, borderRadius: 14 },
  sample: { ...rtlRow, flexWrap: "wrap", gap: 6, justifyContent: "space-between", borderRadius: 18, padding: 12, minHeight: 60 },
});
