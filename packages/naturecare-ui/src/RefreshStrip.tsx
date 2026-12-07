// The light refresh indicator (skeleton loading brief, 7 December 2026): data already on screen is being checked, so it
// stays where it is and a thin brand line slides along the top edge of the content, over it, never pushing it. It runs
// from the right edge toward the left (the reading direction), 1.1 s a pass, linear (constant motion); with reduced
// motion it is a still line at half strength. Heard once: «جارٍ تحديث البيانات».
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from "react-native";
import { withAlpha } from "./color";
import { useReduceMotion, useUITheme } from "./theme";

export function RefreshStrip({ label = "جارٍ تحديث البيانات", testID = "refresh-strip" }: { label?: string; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [width, setWidth] = useState(0);
  const pass = useRef(new Animated.Value(0)).current;
  useEffect(() => { AccessibilityInfo.announceForAccessibility(label); }, [label]);
  useEffect(() => {
    if (reduced || !width) return;
    pass.setValue(0);
    const loop = Animated.loop(Animated.timing(pass, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: Platform.OS !== "web" }));
    loop.start();
    return () => loop.stop();
  }, [reduced, width, pass]);
  const segment = Math.max(48, width * 0.32);
  return (
    <View pointerEvents="none" testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      style={[styles.track, { backgroundColor: withAlpha(theme.brand, 0.14) }]}>
      {reduced ? <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(theme.brand, 0.5) }]} />
        : width > 0 && <Animated.View style={[styles.segment, { width: segment, backgroundColor: theme.brand,
          transform: [{ translateX: pass.interpolate({ inputRange: [0, 1], outputRange: [width, -segment] }) }] }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { position: "absolute", top: 0, left: 0, right: 0, height: 3, overflow: "hidden", zIndex: 5 },
  segment: { position: "absolute", top: 0, bottom: 0, left: 0, borderRadius: 2 },
});
