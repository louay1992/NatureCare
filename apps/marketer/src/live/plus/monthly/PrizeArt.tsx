import React, { useId } from "react";
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Stop } from "react-native-svg";
import { usePalette } from "../../../design/Theme";

// The lid lifts when the prize is revealed. All metal and leaf tones follow the active theme.
export function PrizeArt({ open = false, size = 114 }: { open?: boolean; size?: number }) {
  const c = usePalette();
  const id = "prize" + useId().replace(/\W/g, "");
  const foil = "url(#" + id + ")";
  const ribbon = "url(#" + id + "r)";
  return <Svg width={size} height={size * 0.87} viewBox="0 0 142 124" aria-hidden pointerEvents="none">
    <Defs>
      <LinearGradient id={id} x1="0%" y1="0%" x2="90%" y2="100%">
        <Stop offset="0" stopColor={c.onHero} /><Stop offset="0.45" stopColor={c.heroAccent} />
        <Stop offset="1" stopColor={c.gold} />
      </LinearGradient>
      <LinearGradient id={id+"r"} x1="0%" y1="0%" x2="100%" y2="0%">
        <Stop offset="0" stopColor={c.gold} /><Stop offset="0.5" stopColor={c.onHero} /><Stop offset="1" stopColor={c.gold} />
      </LinearGradient>
    </Defs>
    <Ellipse cx="70" cy="106" rx="50" ry="7" fill={c.heroFrom} opacity={0.75} />
    <Circle cx="70" cy="64" r="52" stroke={c.heroAccent} opacity={0.22} fill="none" />
    <Circle cx="70" cy="64" r="57" stroke={c.heroAccent} strokeDasharray="1 6" opacity={0.52} fill="none" />
    {[false, true].map(mirror => <G key={String(mirror)} transform={mirror ? "translate(141 0) scale(-1 1)" : undefined}>
      <Path d="M56 104Q18 89 17 51M32 89Q17 85 6 76" stroke={c.heroAccent} fill="none" />
      <Path d="M20 70Q2 60 8 41Q25 51 20 70M26 82Q25 63 36 61Q41 75 26 82M32 90Q13 78 4 88Q18 100 32 90M48 101Q21 91 19 105Q33 111 48 101" fill={foil} opacity={mirror ? 0.66 : 0.88} />
    </G>)}
    <G transform="rotate(-8 70 70)">
      <Path d="M38 61H85V106L40 98Z" fill={foil} />
      <Path d="M85 61L105 56V98L85 106Z" fill={c.gold} stroke={c.heroAccent} strokeWidth={0.7} />
      <Path d="M54 64L66 66V103L54 101Z" fill={c.heroTo} />
      <Path d="M92 65L99 63V100L92 103Z" fill={c.heroFrom} />
      <Path d="M38 60L85 68L105 60V69L85 77L38 69Z" opacity={0.24} fill={c.heroFrom} />
      <G transform={open ? "translate(-6 -21) rotate(-5 70 52)" : undefined}>
        <Path d="M34 51L55 43L109 50L85 59Z" fill={c.onHero} />
        <Path d="M34 51L85 59V72L34 64Z" fill={ribbon} />
        <Path d="M85 59L109 50V63L85 72Z" fill={c.gold} stroke={c.heroAccent} strokeWidth={0.8} />
        <Path d="M53 54L75 46L86 47L66 56V69L53 67ZM91 57L99 54V67L91 70Z" fill={c.heroTo} />
        <Path d="M69 51C25 48 42 13 61 34Q66 39 69 51ZM69 51C77 18 105 27 94 41Q87 50 69 51Z" fill="none" stroke={ribbon} strokeWidth={6} strokeLinejoin="round" />
        <Path d="M70 48Q52 47 44 60L43 52L35 53Q53 41 70 48Q92 45 102 59L94 57L91 63Q81 51 70 48" fill={foil} />
        <Circle cx="69" cy="49" r="6" fill={ribbon} />
      </G>
    </G>
    {[[26,26,6],[110,26,8],[130,55,4],[12,70,3],[40,14,2],...(open ? [[54,50,5],[78,42,7],[92,47,3]] : [])].map(([x,y,r]) =>
      <Path key={x} transform={'translate('+x+' '+y+') scale('+r/6+')'} d="M0 -7Q1 -1 6 0Q1 1 0 7Q-1 1 -6 0Q-1 -1 0 -7" fill={c.heroAccent} />)}
  </Svg>;
}
