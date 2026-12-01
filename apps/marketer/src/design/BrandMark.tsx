import React, { useEffect, useState } from "react";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { timing } from "./motion";
import { Image } from "expo-image";

// The NatureCare Marketer logo (gold bag, green flower and leaf), shown as designed in the header and on
// sign-in. assets/marketer-mark.png is a 256 px copy of assets/marketer-icon.png, which is the launcher icon.
// uri is a logo set from the console (src/live/BrandLogo.tsx); the bundled mark shows while it loads and
// whenever it cannot be loaded.
const mark = require("../../assets/marketer-mark.png");

export function BrandMark({ size = 46, label, uri, animated = false }: { size?: number; label?: string; uri?: string; animated?: boolean }) {
  const [failed, setFailed] = useState<string>();
  const reveal = useSharedValue(animated ? 0 : 1);
  useEffect(() => { reveal.set(timing(1, 360)); }, [reveal]);
  const entry = useAnimatedStyle(() => ({ opacity: reveal.get(), transform: [{ translateY: (1 - reveal.get()) * 9 }, { scale: 0.94 + reveal.get() * 0.06 }] }));
  const remote = !!uri && uri !== failed;
  return (
    <Animated.View style={entry}><Image source={remote ? { uri } : mark} placeholder={mark} placeholderContentFit="cover" contentFit="cover"
      cachePolicy="memory-disk" transition={remote ? 180 : 0} onError={() => uri && setFailed(uri)}
      accessible={!!label} accessibilityLabel={label}
      style={{ width: size, height: size, borderRadius: size * 0.24 }} /></Animated.View>
  );
}
