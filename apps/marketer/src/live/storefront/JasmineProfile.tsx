import React, { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { ChevronDown, type LucideProps } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path } from "react-native-svg";
import { PumpCounter, withAlpha } from "@naturecare/ui";
import { JasmineIcon } from "../../design/JasmineIcon";
import { useReducedMotionSetting } from "../../design/motion";
import { usePalette, useTextScale } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { RollingAmount } from "../../design/RollingAmount";
import { Txt } from "../../design/kit";
import { font, touch } from "../../design/tokens";
import { rtlRow, Sheet } from "./controls";

// The source ornament uses fixed points. Never randomise them when balances change.
const sky = Array.from({ length: 22 }, (_, j) => {
  const r = j / 21;
  return `M${40 + 154*r} -17 C${280 - 90*r} ${57 + 60*r} ${-22 + 66*r} ${64 + 12*r} -20 ${167 - 72*r}`;
});
const rim = Array.from({ length: 19 }, (_, i) => `M${10 + 3*i} 152 C${34 + 2*i} ${67 + 2*i} ${183 - i*4} ${155 - 2*i} 229 ${8 + 6*i}`);
const specks = (() => {
  let seed = 7145;
  const rnd = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  return Array.from({ length: 80 }, () => ({ x: rnd()*171, y: rnd()*111, r: rnd()*0.83+0.13, opacity: 0.11+0.72*rnd() }));
})();

export const JasmineSky = React.memo(function JasmineSky({ radius }: { radius: number }) {
  const c = usePalette();
  return <View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, {borderRadius:radius, overflow:"hidden"}]}>
    <LinearGradient colors={[withAlpha(c.heroFrom,0.54), withAlpha(c.heroFrom,0), withAlpha(c.scrim,0.6)]}
      start={{x:0,y:0}} end={{x:0.38,y:1}} style={StyleSheet.absoluteFill} />
    <View style={{ position:"absolute", left:0, top:0 }}>
      <Svg width={255} height={157} viewBox="0 0 270 170">
        {sky.map((d,i) => <Path key={i} d={d} stroke={c.heroAccent} strokeWidth={0.5} opacity={0.2 - i*0.006} fill="none" />)}
        {specks.map((s,i) => <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill={c.heroAccent} opacity={s.opacity} />)}
      </Svg>
    </View>
    <View style={{position:"absolute", right:0, bottom:-34}}>
      <Svg width={185} height={137} viewBox="0 0 214 148">
        {rim.map((d,i) => <Path key={i} d={d} stroke={c.gold} strokeWidth={0.55} opacity={0.38 - i*0.011} fill="none" />)}
      </Svg>
    </View>
  </View>;
});

// A local, unconstrained copy measures *the actual font* at this width, including
// emoji and mixed scripts. The button never grows beyond two lines. Its sheet
// does not move the rank or the two independent balance targets underneath.
export function ProfileName({ name, classic }: { name: string; classic: boolean }) {
  const c = usePalette();
  const scale = useTextScale();
  const { fontScale } = useWindowDimensions();
  const [overflow, setOverflow] = useState(false);
  const [open, setOpen] = useState(false);
  const line = Math.round((classic ? 31 : 28) * scale);
  const type = { fontFamily: font.bold, fontSize: Math.round((classic ? 21 : 19)*scale), lineHeight: line };
  const multiplier = Platform.OS === "web" ? 1 : Math.min(fontScale, 1.6);
  return <View>
    <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants"
      style={{ position:"absolute", top:0, right:0, left:0, height:1, opacity:0, overflow:"hidden" }}>
      <Txt style={[type, { flexShrink:0 }]} onLayout={e => {
        const height = e.nativeEvent.layout.height;
        if (height > 0) setOverflow(height > line * 2.35 * multiplier);
      }}>{name}</Txt>
    </View>
    <Pressable accessibilityLabel={overflow ? "عرض الاسم الكامل، " + name : name}
      accessibilityRole={overflow ? "button" : "text"} disabled={!overflow} onPress={() => setOpen(true)}
      style={({pressed}) => [rtlRow, {minHeight: overflow ? touch : 0, opacity: pressed ? 0.8 : 1}]}>
      <Txt numberOfLines={2} ellipsizeMode="tail" tone="onHero" style={[type, {flex:1}]}>{name}</Txt>
      {overflow && <ChevronDown size={17} color={c.heroAccent} aria-hidden />}
    </Pressable>
    {open && <Sheet title="الاسم الكامل" onClose={() => setOpen(false)}>
      <Txt kind="heading" selectable>{name}</Txt>
    </Sheet>}
  </View>;
}

export function JasmineBalance({ amount, wide }: { amount: number; wide: boolean }) {
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const [started, setStarted] = useState(reduced);
  useEffect(() => {
    if (started) return;
    const frame = requestAnimationFrame(() => setStarted(true));
    return () => cancelAnimationFrame(frame);
  }, [started]);
  const exact = formatMoney(amount);
  if (amount < 0 || !Number.isSafeInteger(amount) || exact.length > 19)
    return <RollingAmount value={amount} kind="heading" tone="onHero" />;
  return <View style={{alignItems:"flex-end"}}>
    <PumpCounter value={started || reduced ? amount : 0} size={wide ? 26 : 23}
      pace="meter" color={c.onHero} accessibilityLabel={exact} />
  </View>;
}

export const AccountEye = ({ size }: LucideProps) => <JasmineIcon name="eye" size={Number(size ?? 23)} />;
export const AccountHidden = ({ size }: LucideProps) => {
  const c = usePalette();
  return <View>
    <AccountEye size={size} />
    <View style={[StyleSheet.absoluteFill, {justifyContent:"center", transform:[{rotate:"43deg"}]}]}>
      <View style={{height:2, backgroundColor:c.onHero}} />
    </View>
  </View>;
};
