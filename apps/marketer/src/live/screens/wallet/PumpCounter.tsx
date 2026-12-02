import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { formatAmount, formatMoney } from "../../../design/format";
import { font } from "../../../design/tokens";
import { useTextScale } from "../../../design/Theme";

// A fuel-pump counter: every digit is a wheel that rolls to its new figure, the units first and the higher places a
// beat later, so a changing amount reads as a meter running up or down rather than text being replaced.
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

function Wheel({ digit, place, height, size, color }: { digit: number; place: number; height: number; size: number; color: string }) {
  const y = useSharedValue(-digit * height);
  useEffect(() => {
    y.set(withDelay(place * 30, withTiming(-digit * height, { duration: 280, easing: EASE_OUT, reduceMotion: ReduceMotion.System })));
  }, [digit, height, place, y]);
  const roll = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  return (
    <View style={{ height, overflow: "hidden" }}>
      <Animated.View style={roll}>
        {DIGITS.map((d) => <Text key={d} allowFontScaling={false} style={[styles.figure, { height, lineHeight: height, fontSize: size, color }]}>{d}</Text>)}
      </Animated.View>
    </View>
  );
}

export function PumpCounter({ value, hidden = false, color, size = 40, currency = true, accessibilityLabel }: {
  value: number; hidden?: boolean; color: string; size?: number; currency?: boolean;
  /** What a screen reader hears instead of the money amount (e.g. a points balance). */
  accessibilityLabel?: string;
}) {
  const scale = useTextScale();
  const fontSize = Math.round(size * Math.min(scale, 1.3));
  const height = Math.round(fontSize * 1.25);
  const text = formatAmount(Math.max(0, Math.round(value)));
  const chars = text.split("");
  return (
    <View accessible accessibilityLabel={accessibilityLabel ?? (hidden ? "المبلغ مخفي" : formatMoney(value))} style={styles.row}>
      {/* The currency on the left of the figures, as every other amount in the app reads in Arabic. */}
      {currency && <Text allowFontScaling={false} style={[styles.currency, { fontSize: Math.round(fontSize * 0.42), color }]}>ل.س</Text>}
      {hidden ? <Text allowFontScaling={false} style={[styles.figure, { fontSize, lineHeight: height, color }]}>••••</Text>
        : chars.map((char, index) => {
          const place = chars.length - 1 - index; // keyed from the units so a new leading digit does not reshuffle wheels
          return /\d/.test(char)
            ? <Wheel key={"d" + place} digit={Number(char)} place={place} height={height} size={fontSize} color={color} />
            : <Text key={"s" + place} allowFontScaling={false} style={[styles.figure, { fontSize, lineHeight: height, color }]}>{char}</Text>;
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", direction: "ltr" },
  figure: { fontFamily: font.bold, textAlign: "center", fontVariant: ["tabular-nums"] },
  currency: { fontFamily: font.bold, paddingBottom: 6, marginRight: 6, opacity: 0.85 },
});
