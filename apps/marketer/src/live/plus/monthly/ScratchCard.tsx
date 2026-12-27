import React, { useEffect, useId, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated, { cancelAnimation, ReduceMotion, useAnimatedProps, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle, Defs, G, LinearGradient, Mask, Path, Pattern, Rect, Stop, Text as SvgText } from "react-native-svg";
import { usePalette } from "../../../design/Theme";
import { EASE_OUT, useReducedMotionSetting } from "../../../design/motion";
import { font } from "../../../design/tokens";
import { SCRATCH_COLUMNS, SCRATCH_RADIUS, SCRATCH_ROWS, markScratch } from "./scratchCoverage";
import { insideFoil,readMask,saveMask } from "./scratchMemory";
import { ScratchGesture } from "./ScratchGesture";

const MaskStroke = Animated.createAnimatedComponent(Path);
const Shine = Animated.createAnimatedComponent(Rect);
const TouchRing = Animated.createAnimatedComponent(Circle);
const Flecks = Animated.createAnimatedComponent(G);
const cellsCount = SCRATCH_COLUMNS * SCRATCH_ROWS;

export function ScratchCard({ memory,children, disabled, onPercent, onStart, onEnd, number, reduceMotion, reward = false }: {
  children: React.ReactNode; memory?:string|null;
  disabled: boolean;
  onPercent: (next: number) => void;
  onStart: (holding: boolean) => void;
  onEnd: (percent: number, canceled: boolean) => void;
  number?: number;
  reward?: boolean;
  reduceMotion?: boolean;
}) {
  const color = usePalette();
  const reduced = useReducedMotionSetting() || !!reduceMotion;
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
  const sessionKey=memory&&width&&height?memory+"."+width+"x"+height:null;
  useEffect(() => {
    const saved=readMask(sessionKey);
    strokes.set(saved?.mask??"M-100,-100");
    visited.set(saved?.cells??Array(cellsCount).fill(0));
    count.set(saved?.count??0);
    percent.set(saved?.percent??0);
    onPercent(saved?.percent??0);
  }, [count, onPercent, percent, strokes, visited, sessionKey]);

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
    if (start) { touching.set(1); scheduleOnRN(onStart, true); }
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

  const endScratch = (canceled = false) => {
    "worklet";
    touching.set(withTiming(0, { duration: 180, reduceMotion: ReduceMotion.System }));
    if(!scratchingAllowed.get())return;
    if(sessionKey)scheduleOnRN(saveMask,sessionKey,{mask:strokes.get(),cells:visited.get(),count:count.get(),percent:percent.get()});
    const point=previous.get();
    scheduleOnRN(onEnd,percent.get(),canceled||!insideFoil(point.x,point.y,width,height));
  };
  const path = useAnimatedProps(() => ({ d: strokes.get() }));
  const shineProps = useAnimatedProps(() => ({ x: shine.get() }));
  const touchProps = useAnimatedProps(() => ({ cx: touch.get().x, cy: touch.get().y, opacity: touching.get() }));
  const flecks=useAnimatedProps(()=>({x:touch.get().x,y:touch.get().y,opacity:touching.get()}));
  const measure = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    const width = Math.round(layout.width);
    const height = Math.round(layout.height);
    setSize((previous) => width === previous.width && height === previous.height ? previous : { width, height });
  };
  return <View onLayout={measure}>
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      {children}
    </View>
    <ScratchGesture enabled={width > 0 && height > 0} scratch={scratch} finish={endScratch}>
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
            {!reduced && <Shine animatedProps={shineProps} y={0} width={110} height={height} fill={`url(#${id}shine)`} />}
            <Circle cx={width - 38} cy={height / 2} r={25} fill={color.goldSoft} stroke={color.goldInk} />
            <SvgText x={width - 38} y={height / 2 + 8} fill={color.goldInk} fontFamily={font.bold} fontSize={23} textAnchor="middle">{reward ? "★" : String(number ?? 2).padStart(2, "0")}</SvgText>
            <G translateX={(width - 76) / 2} translateY={height / 2} fill="none" stroke={color.goldInk} strokeLinecap="round" strokeLinejoin="round">
              <Circle r={64} strokeWidth={0.9} opacity={0.7} strokeDasharray="1 5" />
              <Circle r={59} fill={color.goldSoft} strokeWidth={1.3} />
              <Circle r={55} strokeWidth={0.7} opacity={0.5} />
              <G translateY={-15}>
                {reward ? <Path d="M-12-6H12V12H-12ZM-15-6V-12H15V-6M0-12V12M0-12C-14-13-12-24-6-21L0-12C14-13 12-24 6-21Z" strokeWidth={2} /> :
                  <Path d="M-17 0L-9 10Q-6 14 0 14H6Q14 14 14 5V-5Q14-9 10-9L5-10L0-12V-22A4 4 0 0 0-8-22V2L-12-3Q-17-7-17 0ZM-16-18H-30L-25-23M-30-18L-25-13M8-18H22L17-23M22-18L17-13" strokeWidth={2.2} />}
                <Path d="M-30 4Q-24 4-24-3Q-24 4-18 4Q-24 4-24 11Q-24 4-30 4M18-7Q24-7 24-14Q24-7 30-7Q24-7 24 0Q24-7 18-7" fill={color.goldInk} stroke="none" />
              </G>
              <SvgText x={0} y={26} textAnchor="middle" fontFamily={font.bold} fontSize={16} fill={color.goldInk} stroke="none">امسحي هنا</SvgText>
            </G>
          </G>
          {!reduced&&<Flecks animatedProps={flecks} fill={color.heroAccent} stroke={color.goldInk} strokeWidth={0.45}>
            {Array.from({length:13},(_,i)=><Circle key={i} cx={Math.cos(2.4*i)*(22+i%5*2)} cy={Math.sin(2.4*i)*(23+i%4*3)} r={.7+(i%3)*.52}/>)}
          </Flecks>}
          {!reduced && <TouchRing animatedProps={touchProps} r={SCRATCH_RADIUS + 3} fill="none" stroke={color.goldInk} strokeWidth={1.2} strokeDasharray="2 5" />}
        </Svg>}
      </View>
    </ScratchGesture>
  </View>;
}
