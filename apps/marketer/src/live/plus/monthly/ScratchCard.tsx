import React, { useEffect, useId, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { cancelAnimation, ReduceMotion, useAnimatedProps, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle, Defs, G, LinearGradient, Mask, Path, Pattern, Rect, Stop, Text as SvgText } from "react-native-svg";
import { usePalette } from "../../../design/Theme";
import { EASE_OUT, useReducedMotionSetting } from "../../../design/motion";
import { font } from "../../../design/tokens";
import { SCRATCH_COLUMNS, SCRATCH_RADIUS, SCRATCH_ROWS, markScratch } from "./scratchCoverage";

const MaskStroke = Animated.createAnimatedComponent(Path);
const Shine = Animated.createAnimatedComponent(Rect);
const TouchRing = Animated.createAnimatedComponent(Circle);
const cellsCount = SCRATCH_COLUMNS * SCRATCH_ROWS;

export function ScratchCard({ children, disabled, onPercent, number, reward = false }: {
  children: React.ReactNode;
  disabled: boolean;
  onPercent: (next: number) => void;
  number?: number;
  reward?: boolean;
}) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const id = "foil" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const [size, setSize] = useState({ width: 0, height: 0 });
  const strokes = useSharedValue("M-100,-100");
  const visited = useSharedValue<number[]>(Array(cellsCount).fill(0));
  const count = useSharedValue(0);
  const percent = useSharedValue(0);
  const previous = useSharedValue({ x: 0, y: 0 });
  const shine = useSharedValue(-200);
  const touch = useSharedValue({ x: -100, y: -100 });
  const touching = useSharedValue(0);
  const scratchingAllowed = useSharedValue(!disabled);
  const { width, height } = size;
  useEffect(() => {
    strokes.set("M-100,-100");
    visited.set(Array(cellsCount).fill(0));
    count.set(0);
    percent.set(0);
    onPercent(0);
  }, [count, height, onPercent, percent, strokes, visited, width]);

  useEffect(() => {
    cancelAnimation(shine);
    shine.set(-200);
    if (!width || reduced || disabled) return;
    shine.set(withDelay(420, withTiming(width + 180, {
      duration: 1200, easing: EASE_OUT, reduceMotion: ReduceMotion.System,
    })));
    return () => cancelAnimation(shine);
  }, [disabled, reduced, shine, width]);

  useEffect(() => { scratchingAllowed.set(!disabled); }, [disabled, scratchingAllowed]);

  function scratch(x: number, y: number, start: boolean) {
    "worklet";
    if (!scratchingAllowed.get()) return;
    const point = { x: Math.round(x), y: Math.round(y) };
    touch.set(point);
    if (start) touching.set(1);
    const from = start ? point : previous.get();
    if (!start && point.x === from.x && point.y === from.y) return;
    previous.set(point);
    let added = 0;
    visited.modify((cells) => {
      "worklet";
      added = markScratch(cells, width, height, from.x, from.y, point.x, point.y);
      return cells;
    }, false);
    // A segment without a newly exposed sample can still connect to the next gesture position. Render the real path.
    if (start) strokes.set(`${strokes.get()}M${point.x},${point.y}l0.01,0`);
    else strokes.set(`${strokes.get()}L${point.x},${point.y}`);
    if (!added) return;
    const cleared = count.get() + added;
    count.set(cleared);
    const next = Math.floor(cleared * 100 / cellsCount);
    if (next !== percent.get()) {
      percent.set(next);
      scheduleOnRN(onPercent, next);
    }
  }

  const drag = usePanGesture({
    // Finish the active finger gesture while a reveal request waits; the worklet gates further scratching.
    enabled: width > 0 && height > 0,
    minDistance: 1,
    maxPointers: 1,
    onActivate: (event) => scratch(event.x - event.translationX, event.y - event.translationY, true),
    onUpdate: (event) => scratch(event.x, event.y, false),
    onDeactivate: (event) => { if (!event.canceled) scratch(event.x, event.y, false); },
    onFinalize: () => { touching.set(withTiming(0, { duration: 180, reduceMotion: ReduceMotion.System })); },
  });
  const path = useAnimatedProps(() => ({ d: strokes.get() }));
  const shineProps = useAnimatedProps(() => ({ x: shine.get() }));
  const touchProps = useAnimatedProps(() => ({ cx: touch.get().x, cy: touch.get().y, opacity: touching.get() }));
  const measure = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    const width = Math.round(layout.width);
    const height = Math.round(layout.height);
    setSize((previous) => width === previous.width && height === previous.height ? previous : { width, height });
  };
  return <View onLayout={measure}>
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      {children}
    </View>
    <GestureDetector gesture={drag} touchAction="none" userSelect="none">
      <View testID="monthly-scratch-surface" collapsable={false} accessible accessibilityRole="image"
        accessibilityLabel={reward ? "غطاء الجائزة، امسحيه لكشفها أو استخدمي زر الكشف" : `غطاء المهمة رقم ${number ?? 2}، امسحيه لكشفها أو استخدمي زر الكشف`}
        style={[StyleSheet.absoluteFill, { backgroundColor: width && height ? "transparent" : color.gold }]}>
        {width > 0 && height > 0 && <Svg width={width} height={height} pointerEvents="none" aria-hidden>
          <Defs>
            <Mask id={id} x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" maskType="luminance">
              <Rect width={width} height={height} fill="#fff" />
              <MaskStroke animatedProps={path} fill="none" stroke="#000" strokeLinecap="round" strokeLinejoin="round" strokeWidth={SCRATCH_RADIUS * 2} />
            </Mask>
            <LinearGradient id={`${id}tone`} x1="0%" y1="100%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={color.gold} />
              <Stop offset="32%" stopColor={color.goldSoft} />
              <Stop offset="58%" stopColor={color.gold} />
              <Stop offset="81%" stopColor={color.goldSoft} />
              <Stop offset="100%" stopColor={color.gold} />
            </LinearGradient>
            <LinearGradient id={`${id}shine`} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor={color.heroAccent} stopOpacity={0} />
              <Stop offset="50%" stopColor={color.heroAccent} stopOpacity={0.7} />
              <Stop offset="100%" stopColor={color.heroAccent} stopOpacity={0} />
            </LinearGradient>
            <Pattern id={`${id}grain`} width={64} height={64} patternUnits="userSpaceOnUse">
              <Path d="M0 44C11 26 22 30 32 12M32 12C28 28 22 38 9 39M32 12C44 14 49 23 45 35M45 35C32 32 29 24 32 12M28 41C42 39 51 44 56 58M28 41C29 53 38 59 56 58M0 63L64-1" stroke={color.goldInk} strokeOpacity={0.13} strokeWidth={0.7} fill="none" />
            </Pattern>
          </Defs>
          <G mask={`url(#${id})`}>
            <Rect width={width} height={height} fill={`url(#${id}tone)`} />
            <Rect width={width} height={height} fill={`url(#${id}grain)`} />
            <Rect x={8} y={8} width={Math.max(0, width - 16)} height={Math.max(0, height - 16)} rx={15} fill="none" stroke={color.goldInk} strokeOpacity={0.35} strokeWidth={0.7} />
            <Path d={`M${width - 76},12V${height - 12}`} stroke={color.goldInk} strokeOpacity={0.35} strokeDasharray="2 5" />
            <SvgText x={width - 38} y={height * 0.53} fill={color.goldInk} fontFamily={font.bold} fontSize={32} textAnchor="middle">{reward ? "+" : String(number ?? 2).padStart(2, "0")}</SvgText>
            <G translateX={(width - 76) / 2} translateY={height * 0.36} fill="none" stroke={color.goldInk} strokeLinecap="round" strokeLinejoin="round">
              <Circle r={27} strokeWidth={0.8} opacity={0.5} />
              <Circle r={23} strokeWidth={0.7} strokeDasharray="1 4" opacity={0.7} />
              {reward ? <Path d="M-12-6H12V12H-12ZM-15-6V-12H15V-6M0-12V12M0-12C-14-13-12-24-6-21L0-12C14-13 12-24 6-21Z" strokeWidth={1.4} /> : <>
                <Path d="M-10 9C-4 1 2-7 10-12M-10 9C-19-5-11-19 10-12C15 6 4 17-10 9ZM-4 2L-11-4M2-5L9-2" strokeWidth={1.5} />
                <Path d="M-15 17L-10 10M14-16L18-20" strokeWidth={1} />
              </>}
            </G>
            {!reduced && <Shine animatedProps={shineProps} y={0} width={140} height={height} fill={`url(#${id}shine)`} />}
          </G>
          {!reduced && <TouchRing animatedProps={touchProps} r={SCRATCH_RADIUS + 3} fill="none" stroke={color.goldInk} strokeWidth={1.2} strokeDasharray="2 5" />}
        </Svg>}
      </View>
    </GestureDetector>
  </View>;
}
