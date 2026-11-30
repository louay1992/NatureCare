import React, { useEffect } from "react";
import { View } from "react-native";
import Svg, { Circle, Path, Ellipse } from "react-native-svg";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { usePalette } from "../../design/Theme";
import { timing } from "../../design/motion";
import { Txt } from "../../design/kit";
export function ClubGarden({
  progress,
  compact = false,
  personalTarget = false,
}: {
  progress: number;
  compact?: boolean;
  personalTarget?: boolean;
}) {
  const c = usePalette(),
    growth = useSharedValue(0);
  useEffect(() => {
    growth.set(timing(progress, 360));
  }, [growth, progress]);
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: 0.92 + growth.value * 0.08 }],
  }));
  return (
    <View
      style={{ flexDirection: "row-reverse", gap: 12, alignItems: "center" }}
    >
      <Animated.View accessible={false} style={style}>
        <Svg
          width={compact ? 64 : 112}
          height={compact ? 64 : 112}
          viewBox="0 0 112 112"
        >
          <Circle cx="56" cy="56" r="53" fill={c.brandSoft} />
          <Ellipse cx="56" cy="89" rx="25" ry="5" fill={c.lineStrong} />
          <Path
            d="M56 87 Q59 68 56 48"
            stroke={c.brand}
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
          <Path d="M56 75 Q27 76 29 54 Q52 53 56 75Z" fill={c.brand} />
          {progress >= 0.25 && (
            <Path d="M57 63 Q84 63 84 41 Q63 40 57 63Z" fill={c.success} />
          )}
          {progress >= 0.5 && (
            <Path d="M56 52 Q37 43 43 28 Q61 33 56 52Z" fill={c.brand} />
          )}
          {progress >= 1 && (
            <>
              <Circle cx="56" cy="30" r="14" fill={c.goldSoft} />
              <Circle cx="56" cy="30" r="7" fill={c.goldInk} />
            </>
          )}
          <Path d="M37 85 H75 L70 102 H42Z" fill={c.heroTo} />
        </Svg>
      </Animated.View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt kind="small" tone="brand">
          حديقة إنجازك
        </Txt>
        <Txt kind="heading">
          {progress >= 1
            ? "أزهرت إنجازاتك"
            : progress >= 0.5
              ? "إنجازك ينمو"
              : "بداية تنمو معكِ"}
        </Txt>
        <Txt kind="caption" tone="soft">
          {Math.round(progress * 100)}٪ {personalTarget ? "من هدفك الحالي" : "نحو المستوى التالي"}
        </Txt>
      </View>
    </View>
  );
}
