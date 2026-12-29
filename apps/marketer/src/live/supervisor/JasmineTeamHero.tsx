// The brooch and its caption move together. Use the same release rules as the
// shop's stage, and leave the list's vertical gesture free until a horizontal drag.
import React, { useCallback, useEffect, useId, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, withSpring } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Defs, Ellipse, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { withAlpha } from "@naturecare/ui";
import { PumpCounter } from "@naturecare/ui/src/PumpCounter";
import { stageDrag, stageRelease, stageReleaseSpeed, stageStep } from "@naturecare/ui/src/stage";
import { ActionPressable as Pressable } from "../../design/ActionPressable";
import { JasmineIcon } from "../../design/JasmineIcon";
import { useKitHaptics } from "../../design/Feedback";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { Txt } from "../../design/kit";
import { font, shadow, touch } from "../../design/tokens";
import { useReducedMotionSetting } from "../../design/motion";
import { useSound } from "../../sound/SoundProvider";
import { rtlRow } from "../storefront/controls";
import type { HomeFigures, SupervisorTeam } from "./data";
import { shownMoney, heroTextSize } from "./overview";

type Props = {
  figures: HomeFigures;
  team: SupervisorTeam;
  period: number;
  hidden: boolean;
  openEarnings: () => void;
  openMembers: () => void;
};

export function JasmineTeamHero({ figures: f, team, period, hidden, openEarnings, openMembers }: Props) {
  const c = usePalette();
  const corners = useCorners();
  const reduced = useReducedMotionSetting();
  const sound = useSound();
  const tick = useKitHaptics();
  const { fontScale } = useWindowDimensions();
  const scale = useTextScale();
  const [width, setWidth] = useState(320);
  const [index, setIndex] = useState(0);
  const gradient = "team" + useId().replace(/[^A-Za-z0-9]/g, "");
  const pages = [
    { title: "حصّتي من الإشراف", value: f.my_share, picture: "jasmine", action: "تفاصيل الأرباح", id: "figure-share",
      note: f.returned && !hidden ? (f.deputy_share ? "بعد حصة النائبة والمرتجعات" : "بعد المرتجعات") : period === 7 ? "صافي آخر 7 أيام" : `صافي آخر ${period} يوماً` },
    { title: "المسوّقات المفعّلات", value: team.active_members, picture: "people", action: "دليل المسوّقات", id: "figure-members",
      note: `متاح ${Math.max(0, team.capacity - team.active_members)} من ${team.capacity} مقعداً` },
    { title: "حصّتي المتوقّعة", value: f.expected, picture: "cash", action: "تفاصيل الأرباح", id: "figure-expected",
      note: "بانتظار التسليم أو التحصيل" },
  ] as const;
  const page = pages[index];
  const members = index === 1;
  const secret = hidden && !members;
  const text = members ? String(page.value) : shownMoney(page.value, secret);
  const large = scale * fontScale > 1.24 || width < 295;
  const jewel = Math.floor(Math.min(large ? 112 : 167, width * (large ? 0.31 : 0.43)));
  const available = width - jewel - 23;
  const numberSize = heroTextSize(text, available, Math.min(36, Math.round(width * 0.091 * scale)));
  const x = useSharedValue(0);
  const moved = useSharedValue(0);
  const light = useSharedValue(0);
  useEffect(() => {
    light.set(0);
    if (!reduced) light.set(withTiming(1, { duration: 1250 }));
  }, [index, reduced, light]);
  const change = useCallback((next: number) => {
    if (index === next) return;
    tick("light");
    sound("swipe_card", { index: next });
    setIndex(next);
  }, [index, sound, tick]);
  const step = useCallback((by: number) => change(stageStep(index, by, 3)), [change, index]);
  const pan = usePanGesture({
    activeOffsetX: [-12, 12], failOffsetY: [-12, 12],
    onUpdate: e => {
      "worklet";
      moved.set(Date.now());
      if (!reduced) x.set(stageDrag(e.translationX, 3));
    },
    onDeactivate: e => {
      "worklet";
      const by = stageRelease(e.translationX, stageReleaseSpeed(e.velocityX, Date.now() - moved.get()), width);
      if (by !== 0) scheduleOnRN(step, by);
    },
    onFinalize: () => {
      "worklet";
      x.set(reduced ? 0 : withSpring(0, { duration: 320, dampingRatio: 0.9 }));
    },
  });
  const travel = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const sheen = useAnimatedStyle(() => ({ transform: [{ translateX: width * (light.get() * 2 - 1) }] }));
  const sparkle = useAnimatedStyle(() => {
    const t = light.get();
    return { transform: [{ rotate: (90 * t) + "deg" }, { scale: Math.max(0, 1 - Math.abs(0.65 - t) * 3) }] };
  });
  return <View testID="team-stage" onLayout={e => {
    const next = Math.floor(e.nativeEvent.layout.width);
    if (next > 0) setWidth(next);
  }} style={{ ...shadow.raised, borderRadius: corners.xl, backgroundColor: c.heroFrom }}>
    <View style={{ overflow: "hidden", borderRadius: corners.xl, borderColor: withAlpha(c.gold, 0.46), borderWidth: 1 }}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden>
        <Svg width="100%" height="100%" viewBox="0 0 360 194" preserveAspectRatio="none">
          <Defs><RadialGradient id={gradient} cx="82%" cy="3%" rx="112%" ry="104%">
            <Stop offset="0" stopColor={c.heroTo} /><Stop offset="0.6" stopColor={c.heroFrom} />
            <Stop offset="1" stopColor={c.scrim} />
          </RadialGradient></Defs>
          <Rect width="360" height="194" fill={`url(#${gradient})`} />
          {Array.from({ length: 28 }, (_, i) => <Ellipse key={i} cx="-108" cy="145" rx={111 + i * 10} ry={45 + i * 4}
            fill="none" stroke={c.heroAccent} strokeOpacity={0.12 - i * 0.004} strokeWidth={0.65} />)}
        </Svg>
        {!reduced && <Animated.View style={[StyleSheet.absoluteFill, sheen]}>
          <LinearGradient style={StyleSheet.absoluteFill} start={{x:0,y:0}} end={{x:1,y:0.5}}
            colors={[withAlpha(c.heroAccent, 0), withAlpha(c.heroAccent, 0.09), withAlpha(c.heroAccent, 0)]} />
        </Animated.View>}
      </View>
      <GestureDetector gesture={pan}>
        <Animated.View style={travel}>
          <Pressable accessibilityRole="button" accessibilityLabel={[page.title, secret ? "المبلغ مخفي" : text, page.note, page.action].join("، ")}
            testID={page.id} onPress={members ? openMembers : openEarnings}
            style={({ pressed }) => [rtlRow, { minHeight: 145, paddingRight: large ? 10 : 16, paddingLeft: 5, paddingTop: 7, opacity: pressed ? 0.87 : 1 }]}>
            <View style={{ flex: 1, alignItems: "flex-end", gap: 3 }}>
              <Txt tone="onHero" style={{ fontFamily: font.bold }}>{page.title}</Txt>
              {secret || page.value < 0 || numberSize < 17
                ? <Txt kind="display" numeric tone="onHero" style={{ fontSize: numberSize }} adjustsFontSizeToFit>{text}</Txt>
                : <Meter value={page.value} members={members} size={numberSize / Math.min(scale, 1.3)} />}
              <Txt kind="caption" style={{ color: c.heroMuted }}>{page.note}</Txt>
              <View style={[rtlRow, { gap: 4, paddingTop: 3 }]}>
                <Txt kind="small" style={{ color: c.heroAccent, fontFamily: font.bold, flexShrink: 1 }}>{page.action}</Txt>
                <ChevronLeft size={16} color={c.heroAccent} aria-hidden />
              </View>
            </View>
            <View pointerEvents="none" aria-hidden style={{ width: jewel, alignItems: "center" }}>
              <JasmineIcon name={page.picture} size={Math.min(150, jewel)} />
              {!reduced && <Animated.View style={[{ position: "absolute", top: "26%", left: "34%" }, sparkle]}>
                <Svg width={19} height={19} viewBox="0 0 20 20"><Path d="M10 0L11 9L20 10L11 11L10 20L9 11L0 10L9 9Z" fill={c.onHero} /></Svg>
              </Animated.View>}
            </View>
          </Pressable>
        </Animated.View>
      </GestureDetector>
      <View style={[rtlRow, { justifyContent: "space-between", paddingHorizontal: 5 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="البطاقة السابقة" style={({ pressed }) => [styles.control, pressed && { backgroundColor: withAlpha(c.onHero, 0.15) }]} onPress={() => step(-1)}>
          <ChevronRight size={19} color={c.onHero} aria-hidden />
        </Pressable>
        <View style={rtlRow}>
          {pages.map((p, i) => <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={p.title}
            accessibilityState={{ selected: i === index }} style={({ pressed }) => [styles.control, pressed && { backgroundColor: withAlpha(c.onHero, 0.15) }]} onPress={() => change(i)}>
            <View style={{ height: 5, width: i === index ? 25 : 6, borderRadius: corners.pill, backgroundColor: i === index ? c.heroAccent : withAlpha(c.heroMuted, 0.55) }} />
          </Pressable>)}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="البطاقة التالية" style={({ pressed }) => [styles.control, pressed && { backgroundColor: withAlpha(c.onHero, 0.15) }]} onPress={() => step(1)}>
          <ChevronLeft size={19} color={c.onHero} aria-hidden />
        </Pressable>
      </View>
    </View>
  </View>;
}

// Masking unmounts every wheel, including the browser's off-screen selectable text.
function Meter({ value, members, size }: { value: number; members: boolean; size: number }) {
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const [started, setStarted] = useState(reduced);
  useEffect(() => {
    if (started) return;
    const frame = requestAnimationFrame(() => setStarted(true));
    return () => cancelAnimationFrame(frame);
  }, [started]);
  return <PumpCounter value={started || reduced ? value : 0} accessible={false} color={c.onHero} pace="meter"
    currency={members ? false : "ل.س"} size={size} />;
}

const styles = StyleSheet.create({ control: { width: touch, height: touch, borderRadius: touch / 2, justifyContent: "center", alignItems: "center" } });
