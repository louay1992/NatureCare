import React, { useEffect, useId, useRef, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  cancelAnimation, Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming, type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { FLOWER_GREEN, FLOWER_PETALS, FLOWER_PIECES } from "@naturecare/ui";
import { usePalette } from "../../../design/Theme";
import { color } from "../../../design/tokens";
import { ReduceMotion, useReducedMotionSetting } from "../../../design/motion";
import { petalStation, useBloomTones } from "./BloomDial";

type Props = {
  scene: "step" | "prize" | "win";
  completed: number;
  total: number;
  kind: string;
  onScatter: () => void;
  disabled?: boolean;
  reduced?: boolean;
};

const canvas = { width: "100%", height: "100%", viewBox: "0 0 360 224", "aria-hidden": true, pointerEvents: "none" } as const;
const sparkles = [[110,53],[254,62],[92,146],[261,163],[281,116],[63,92],[206,26],[134,179],[89,111],[240,88],[245,193],[295,146]];
const paint = (id: string) => "url(#" + id + ")";

// Keep the foil and coin highlights consistent across themes, while the velvet follows the active palette.
// Each SVG layer needs its own definitions on Android, and unique fragment IDs on the web.
function Finishes({ id }: { id: string }) {
  const c = usePalette();
  return <Defs>
    <LinearGradient id={id} x1="0%" y1="0%" x2="80%" y2="100%">
      <Stop offset="0" stopColor={color.goldSoft} /><Stop offset=".19" stopColor={color.onBrand} />
      <Stop offset=".39" stopColor={color.gold} /><Stop offset=".53" stopColor={color.warning} />
      <Stop offset=".72" stopColor={color.warningSoft} /><Stop offset=".84" stopColor={color.goldSoft} />
      <Stop offset="1" stopColor={color.gold} />
    </LinearGradient>
    <LinearGradient id={id+"s"} x1="0%" x2="100%" y1="0%" y2="0%">
      <Stop offset="0" stopColor={color.goldInk} /><Stop offset=".1" stopColor={color.gold} />
      <Stop offset=".25" stopColor={color.warningSoft} /><Stop offset=".67" stopColor={color.gold} />
      <Stop offset=".94" stopColor={color.warning} /><Stop offset="1" stopColor={color.goldSoft} />
    </LinearGradient>
    <LinearGradient id={id+"v"} x1="20%" y1="0%" x2="65%" y2="100%">
      <Stop offset="0" stopColor={c.heroTo} /><Stop offset=".3" stopColor={c.success} />
      <Stop offset="1" stopColor={c.heroTo} />
    </LinearGradient>
    <RadialGradient id={id+"g"} cx="28%" cy="20%" r="85%">
      <Stop offset="0" stopColor={c.success} /><Stop offset=".68" stopColor={c.heroTo} />
      <Stop offset="1" stopColor={c.heroFrom} />
    </RadialGradient>
  </Defs>;
}

function Backdrop({ id }: { id: string }) {
  const c = usePalette();
  const tones = useBloomTones();
  return <Svg {...canvas} preserveAspectRatio="none">
    <Defs>
      <RadialGradient id={id} cx="50%" cy="62%" r="68%">
        <Stop offset="0" stopColor={color.gold} /><Stop offset=".25" stopColor={tones.glow} />
        <Stop offset=".58" stopColor={tones.base} /><Stop offset="1" stopColor={tones.deep} />
      </RadialGradient>
    </Defs>
    <Rect width="360" height="224" fill={paint(id)} />
    {Array.from({ length: 26 }, (_, i) =>
      <Path key={i} d="M175 86L162 -112L194 -119L184 85" fill={color.warningSoft}
        opacity={i % 2 ? .05 : .09} transform={`rotate(${i * 360 / 26} 180 110)`} />)}
    {sparkles.map(([x, y], i) => <Path key={x} d="M0 -12Q.5 -1 9 0Q1 1 0 12Q-1 1 -9 0Q-1 -1 0 -12"
      fill={color.warningSoft} opacity={i % 2 ? .6 : 1} transform={`translate(${x} ${y}) scale(${i % 3 * .24 + .42})`} />)}
    <Path d="M0 224Q180 202 360 224Z" fill={c.surface} />
  </Svg>;
}

function Mark({ x, y, size, fill }: { x: number; y: number; size: number; fill: string }) {
  return <Path transform={`translate(${x - size/2} ${y - size/2}) scale(${size/1000})`}
    d={FLOWER_PETALS} fill={fill} fillRule="evenodd" />;
}

function Coin({ x, y, r, foil, crown }: { x: number; y: number; r: number; foil: string; crown?: boolean }) {
  return <G transform={`translate(${x} ${y}) scale(${r / 50})`}>
    <Circle r={50} cy={3} fill={color.warning} />
    <Circle r={50} fill={foil} stroke={color.warningSoft} strokeWidth={1.2} />
    <Circle r={43} fill={color.gold} stroke={color.goldInk} strokeWidth={1.8} />
    <Circle r={39} fill="none" stroke={color.warningSoft} strokeWidth={2} strokeDasharray="1 3" />
    {crown ? <Path d="M-21 -10l12 6 9-15 9 15 12-6-4 18h-34z M-17 15h34"
      fill={color.goldInk} stroke={color.warningSoft} strokeWidth={2} /> : <>
      <Mark x={0} y={2} size={62} fill={color.goldInk} />
      <Mark x={0} y={0} size={62} fill={color.warningSoft} />
    </>}
  </G>;
}

function Treasure({ id, kind }: { id: string; kind: string }) {
  const foil = paint(id);
  if (kind === "points") return <>
    <Coin x={147} y={92} r={26} foil={foil} /><Coin x={207} y={96} r={23} foil={foil} crown />
    <Coin x={177} y={77} r={34} foil={foil} />
  </>;
  if (kind === "cash") return <>
    <G transform="rotate(-13 180 85)">
      <Rect x={125} y={52} width={100} height={59} rx={8} fill={color.success} stroke={color.gold} strokeWidth={2} />
      <Rect x={130} y={57} width={90} height={49} rx={6} fill="none" stroke={color.brandSoft} />
      <Mark x={175} y={81} size={39} fill={color.warningSoft} />
    </G>
    <Coin x={209} y={94} r={25} foil={foil} />
  </>;
  if (kind === "product_delivery") return <G transform="rotate(-10 181 87)">
    <Rect x={173} y={28} width={14} height={24} rx={7} fill={color.onBrand} />
    <Rect x={166} y={43} width={28} height={18} rx={4} fill={paint(id+"s")} />
    <Rect x={157} y={58} width={46} height={67} rx={10} fill={paint(id+"v")} stroke={color.goldSoft} />
    <Rect x={158} y={71} width={44} height={40} fill={color.onBrand} />
    <Mark x={180} y={91} size={29} fill={color.success} />
  </G>;
  return <G transform="rotate(-12 180 86)">
    <Path d="M134 56h91v21a8 8 0 0 0 0 16v21h-91V93a8 8 0 0 0 0-16Z" fill={foil} stroke={color.goldSoft} strokeWidth={2} />
    <Path d="M201 57v56" stroke={color.goldInk} strokeWidth={2} strokeDasharray="3 3" />
    {kind === "invoice_percent" ? <G transform="translate(166 85)" stroke={color.goldInk} strokeWidth={4} fill="none">
      <Path d="M-12 11l24-22" /><Circle cx={-8} cy={-8} r={4} /><Circle cx={8} cy={8} r={4} />
    </G> : <Mark x={166} y={85} size={36} fill={color.goldInk} />}
  </G>;
}

function Lid({ id }: { id: string }) {
  const c = usePalette();
  return <Svg {...canvas}>
    <Finishes id={id} />
    <Path d="M104 93L181 72L256 92L256 113L178 135L104 114Z" fill={paint(id+"v")} stroke={c.heroFrom} strokeWidth={1.5} />
    <Path d="M104 93L181 72L256 92L178 114Z" fill={c.success} stroke={color.warningSoft} strokeWidth={1.1} />
    <Path d="M178 114L256 92V113L178 135Z" fill={c.heroTo} />
    <Path d="M104 114L178 135L256 113" stroke={color.gold} strokeWidth={1.5} fill="none" />
    <Path d="M132 101L207 79L224 84L150 106V127L132 122Z M207 106L135 85L151 80L225 101V122L207 127Z" fill={paint(id+"s")} />
    <Path d="M180 94C138 58 116 76 129 86Q143 95 180 94M180 94C224 58 242 76 229 86Q214 96 180 94"
      fill={color.warning} stroke={color.gold} strokeWidth={2} />
    <Path d="M181 94C166 43 118 39 126 78C136 59 163 82 176 98Z M178 95C190 42 239 41 232 78C219 62 196 80 184 97Z"
      fill={paint(id)} stroke={color.warningSoft} />
    <Path d="M175 88Q154 86 135 97L141 99L144 107Q166 95 179 98 M185 90Q210 88 228 97L218 100L216 107L179 95" fill={paint(id)} />
    <Rect x={169} y={79} width={22} height={20} rx={8} fill={paint(id+"s")} />
  </Svg>;
}

function Gift({ id, kind, won, scale, progress }: {
  id: string; kind: string; won: boolean; scale: number; progress: SharedValue<number>;
}) {
  const c = usePalette();
  const lid = useAnimatedStyle(() => {
    const t = won ? progress.get() : 0;
    const stops = [0, .1, .55, 1];
    return { transform: [
      { translateX: scale * interpolate(t, stops, [0, 0, -56, -82]) },
      { translateY: scale * interpolate(t, stops, [0, 0, -53, -42]) },
      { rotate: interpolate(t, stops, [0, 0, -28, -26]) + "deg" },
      { scale: interpolate(t, stops, [1, 1, .9, .67]) },
    ] };
  });
  const prize = useAnimatedStyle(() => {
    const t = progress.get();
    const stops = [0, .2, .7, 1];
    return { opacity: interpolate(t, stops, [0, 0, 1, 1]), transform: [
      { translateY: scale * interpolate(t, stops, [47, 47, -16, -8]) },
      { scale: interpolate(t, stops, [.25, .25, 1.095, 1]) },
    ] };
  });
  return <>
    <Svg {...canvas}>
      <Ellipse cx={180} cy={197} rx={92} ry={12} fill={c.heroFrom} opacity={.65} />
      <Path d="M112 108L181 87L248 108L248 175L178 196L112 177Z" fill={c.heroFrom} stroke={color.gold} />
      <Path d="M112 108L178 127L248 108L180 89Z" fill={color.goldInk} stroke={color.gold} strokeWidth={4} />
    </Svg>
    {won && <Animated.View style={[StyleSheet.absoluteFill, prize]}>
      <Svg {...canvas}><Finishes id={id+"p"} /><Treasure id={id+"p"} kind={kind} /></Svg>
    </Animated.View>}
    <View style={StyleSheet.absoluteFill}>
      <Svg {...canvas}>
        <Finishes id={id} />
        <Path d="M111 107L178 125L178 197L111 177Z" fill={paint(id+"v")} stroke={c.success} />
        <Path d="M178 125L249 106V176L178 197Z" fill={paint(id+"g")} stroke={c.success} />
        <Path d="M137 114L152 118V190L137 185Z M203 118L218 114V185L203 190Z" fill={paint(id+"s")} />
        <Path d="M111 108l67 19 70-20" stroke={color.warningSoft} fill="none" strokeWidth={1.6} />
        <Circle cx={178} cy={158} r={21} fill={paint(id)} stroke={color.warningSoft} strokeWidth={1.5} />
        <Circle cx={178} cy={158} r={17.5} fill={c.heroTo} />
        <Mark x={178} y={158} size={29} fill={paint(id)} />
      </Svg>
    </View>
    <Animated.View style={[StyleSheet.absoluteFill, lid]}><Lid id={id+"l"} /></Animated.View>
  </>;
}

// Same clockwise bearing from twelve o'clock and RTL sequence as the live dial.
function segment(index: number, count: number) {
  const bearing = -index * 360 / count;
  function point(angle: number) {
    const radians = angle * Math.PI / 180;
    return `${180 + Math.sin(radians) * 58} ${102 - Math.cos(radians) * 58}`;
  }
  return `M${point(bearing + 5)}A58 58 0 ${count === 1 ? 1 : 0} 1 ${point(bearing + 360 / count - 5)}`;
}

function Medal({ id, completed, total, progress }: Pick<Props, "completed" | "total"> & {
  id: string; progress: SharedValue<number>;
}) {
  const c = usePalette();
  const foil = paint(id);
  const seal = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, .35, .63, 1], [0, 0, 1, 1]),
    transform: [{ scale: interpolate(progress.get(), [0, .35, .8, 1], [.8, .8, 1.03, 1]) }],
  }));
  return <>
    <Svg {...canvas}>
      <Finishes id={id} />
      <Path d="M149 119L109 198L139 192L150 211L180 153L210 211L221 192L251 198L211 119" fill={paint(id+"v")} stroke={foil} strokeWidth={2} />
      <Circle cx={180} cy={102} r={79} fill={foil} stroke={color.warningSoft} strokeWidth={1.5} />
      <Circle cx={180} cy={102} r={71} fill={paint(id+"g")} stroke={color.goldInk} strokeWidth={2} />
      <Circle cx={180} cy={102} r={64} stroke={color.gold} strokeWidth={2} fill="none" strokeDasharray="1.5 4" />
      {Array.from({ length: total }, (_, i) =>
        <Path key={i} d={segment(i, total)} strokeLinecap="round" fill="none" stroke={i < completed ? foil : c.onHero}
          opacity={i < completed ? 1 : .22} strokeWidth={4.3} />)}
      <G transform="translate(137 59) scale(.086)">
        {FLOWER_PIECES.map((d, i) => <Path key={i} d={d}
          fill={total > 0 && petalStation(i, total) < completed ? foil : c.success} />)}
      </G>
    </Svg>
    <Animated.View style={[StyleSheet.absoluteFill, seal]}>
      <Svg {...canvas}>
        <Circle cx={231} cy={154} r={24} stroke={color.gold} strokeWidth={3} fill={color.onBrand} />
        <Path d="M220 154l8 8 15-17" stroke={color.brand} fill="none" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  </>;
}

const petalTones = [color.warningSoft, color.gold, color.onBrand, FLOWER_GREEN, color.success, color.goldSoft];

// A single UI-thread clock drives all the petals. The stagger and flight paths are deterministic.
function FallingPetal({ index, burst, scale }: { index: number; burst: SharedValue<number>; scale: number }) {
  const direction = index % 2 ? -1 : 1;
  const reach = 58 + index * 47 % 148;
  const lift = 74 + index * 37 % 86;
  const spin = 280 + index * 71 % 470;
  const delay = index % 5 * .027;
  const flight = useAnimatedStyle(() => {
    const t = Math.max(0, (burst.get() - delay) / (1 - delay));
    return {
      opacity: Math.min(1, t * 18, (1 - t) * 4),
      transform: [
        { translateX: scale * direction * (15 + reach * (1 - Math.exp(-3 * t)) + 8 * Math.sin(index + t * 13)) },
        { translateY: scale * (18 - 4 * lift * t * (1 - t) + 145 * t * t) },
        { rotate: direction * spin * t + "deg" },
        { scaleX: Math.cos(t * 12) },
      ],
    };
  });
  return <Animated.View style={[{
    position: "absolute", backgroundColor: petalTones[index % petalTones.length],
    width: 4 + index % 4, height: index % 3 ? 9 : 13,
    borderTopLeftRadius: 8, borderBottomRightRadius: 8,
  }, flight]} />;
}

function animate(clock: SharedValue<number>, duration: number) {
  clock.set(0);
  clock.set(withTiming(1, { duration, easing: Easing.linear, reduceMotion: ReduceMotion.System }));
}

function Stage({ scene, completed, total, kind, disabled, onScatter, reduced: localReduced }: Props) {
  const id = "bloom" + useId().replace(/\W/g, "");
  const reduced = useReducedMotionSetting() || !!localReduced;
  const { width, height } = useWindowDimensions();
  const [measured, setMeasured] = useState(0);
  const stageHeight = height < 700 ? 156 : 216;
  const scale = Math.min((measured || width) / 360, stageHeight / 224);
  const progress = useSharedValue(reduced ? 1 : 0);
  const burst = useSharedValue(1);
  const tap = useSharedValue(1);
  const skipped = useRef(false);
  useEffect(() => {
    if (reduced) {
      skipped.current = true;
      progress.set(1);
      burst.set(1);
      tap.set(1);
    } else if (!skipped.current) {
      animate(progress, scene === "win" ? 880 : 600);
      if (scene !== "prize") animate(burst, scene === "win" ? 1660 : 1320);
    }
    return () => {
      cancelAnimation(progress);
      cancelAnimation(burst);
      cancelAnimation(tap);
    };
  }, [burst, progress, reduced, scene, tap]);

  const entrance = useAnimatedStyle(() => {
    const t = progress.get();
    const stops = [0, .6, 1];
    const stamp = scene === "step";
    const size = scene === "win" ? 1 : interpolate(t, stops, [stamp ? .49 : .8, 1.055, 1]);
    return { transform: [
      { rotate: scene === "win" ? "0deg" : interpolate(t, stops, [stamp ? -25 : -5, stamp ? 4 : 1, 0]) + "deg" },
      { scale: size * (1 + .055 * Math.sin(Math.PI * tap.get())) },
    ] };
  });
  function scatter() {
    if (disabled) return;
    if (!reduced) {
      animate(burst, 990);
      animate(tap, 420);
    }
    onScatter();
  }
  return <Pressable testID="monthly-bloom-artwork" accessibilityRole="button" accessibilityLabel="انثري البتلات"
    disabled={disabled} accessibilityState={{ disabled: !!disabled }} onPress={scatter}
    onLayout={event => setMeasured(event.nativeEvent.layout.width)}
    style={({ pressed }) => ({ width: "100%", height: stageHeight, overflow: "hidden", opacity: pressed ? 0.88 : 1 })}>
    <Backdrop id={id+"b"} />
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, entrance]}>
      {scene === "step" ? <Medal id={id} completed={completed} total={total} progress={progress} />
        : <Gift id={id} kind={kind} won={scene === "win"} scale={scale} progress={progress} />}
    </Animated.View>
    {!reduced && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
      {Array.from({ length: scene === "win" ? 32 : 24 }, (_, i) =>
        <FallingPetal key={i} index={i} burst={burst} scale={scale} />)}
    </View>}
  </Pressable>;
}

export function BloomArtwork(props: Props) {
  return <Stage key={props.scene} {...props} />;
}
