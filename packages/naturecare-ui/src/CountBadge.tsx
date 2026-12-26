// A small count on the corner of an icon button (the filters on in «طلباتي»). Hidden at zero. It is drawn for the eye
// only: the button's own name says the count to screen readers.
//
// Motion map: when the count appears or changes it pops from 60% with a small overshoot (180ms, ease.pop), once; it
// leaves at once. Reduced motion (the app's or the system's): it simply shows the new count.
// `numerals` "arabic" draws the customer app's Arabic-Indic figures, mapped digit by digit, so every engine shows the same.
import React, { useEffect, useRef } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { duration } from "./motion";
import { useReduceMotion, useUITheme } from "./theme";
import { T, digits } from "./internal";

const pop = Easing.bezier(0.34, 1.56, 0.64, 1);
const ARABIC = "٠١٢٣٤٥٦٧٨٩";

/** `tone` "gold" sits on a filled brand surface (a count on the main button), where a brand badge would vanish; "danger" is
 *  the bell's, as in the marketer's and the supervisor's apps. */
export function CountBadge({ count, style, testID, tone = "brand", numerals = "latin" }: {
  count: number; style?: StyleProp<ViewStyle>; testID?: string; tone?: "brand" | "gold" | "danger";
  /** The figures' script: Latin (the default) or the customer app's Arabic-Indic. */
  numerals?: "latin" | "arabic";
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const scale = useSharedValue(1);
  const shown = useRef(count);
  useEffect(() => {
    if (shown.current === count) return;
    shown.current = count;
    if (reduced || count <= 0) { scale.set(1); return; }
    scale.set(0.6);
    scale.set(withTiming(1, { duration: duration.feedback, easing: pop }));
  }, [count, reduced, scale]);
  const style2 = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  if (count <= 0) return null;
  const fill = tone === "gold" ? theme.gold : tone === "danger" ? theme.danger : theme.brandFill ?? theme.brand;
  const ink = tone === "gold" ? theme.onGold ?? "#14301f" : theme.onBrand;
  const figure = numerals === "arabic" ? digits(count).replace(/[0-9]/g, (d) => ARABIC[Number(d)]) : digits(count);
  return (
    <Animated.View testID={testID} pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[{ position: "absolute", minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center",
        backgroundColor: fill, borderWidth: 1.5, borderColor: theme.surface }, style, style2]}>
      <View>
        <T bold fixed size={11} center color={ink} style={{ lineHeight: 14 }}>{figure}</T>
      </View>
    </Animated.View>
  );
}
