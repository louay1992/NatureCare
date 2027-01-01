// Time that runs out, drawn as the rim of a leaf: what is left of it goes round its edge, and the figure stands in its heart.
import React from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useLeaf } from "./colors";
import { useDew } from "./Ground";
import { L, useLetters } from "./text";

/** From the top to the left and all the way round, against the clock: what has passed opens on the right, as Arabic reads. */
function rim(size: number, line: number) {
  const a = line / 2, b = size - a, r = (b - a) / 2, m = size / 2, k = size * 0.17;
  return `M${m} ${a}A${r} ${r} 0 0 0 ${a} ${m}V${b - k}A${k} ${k} 0 0 0 ${a + k} ${b}H${m}A${r} ${r} 0 0 0 ${b} ${m}A${r} ${r} 0 0 0 ${m} ${a}`;
}
export function LeafDial({ value, figure, word, size = 56, label, tone }: { /** What is left of it, from 1 to 0. */ value: number; figure: string; word: string; size?: number; label: string; tone?: "bad" }) {
  const dew = useDew(), c = useLeaf(), letters = Math.min(1.2, useLetters()), side = Math.round(size * (size > 80 ? 1 : letters)), line = side > 80 ? 6 : 3.5, big = side > 80;
  const path = rim(side, line), r = (side - line) / 2, k = side * 0.17, long = Math.PI * r * 1.5 + (Math.PI / 2) * k + 2 * (r - k), left = Math.max(0, Math.min(1, value));
  return (
    <View accessible accessibilityRole="timer" accessibilityLabel={label} style={{ width: side, height: side, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <Svg width={side} height={side} style={{ position: "absolute" }}>
        <Path d={path} fill="none" stroke="#FFFFFF" strokeOpacity={0.24} strokeWidth={line} />
        {left > 0 && <Path d={path} fill="none" stroke={tone === "bad" ? "#FFB4A6" : c.gold} strokeWidth={line} strokeLinecap="round" strokeDasharray={[long * left, long + 10]} />}
      </Svg>
      <L selectable={false} allowFontScaling={false} weight={800} color="#FFFFFF" style={{ fontSize: big ? side * 0.28 : 19 * letters, lineHeight: big ? side * 0.33 : 22 * letters, writingDirection: "ltr" }}>{figure}</L>
      <L selectable={false} allowFontScaling={false} color={dew.soft} style={{ fontSize: big ? 14 : 12, lineHeight: big ? 21 : 16 }}>{word}</L>
    </View>
  );
}
