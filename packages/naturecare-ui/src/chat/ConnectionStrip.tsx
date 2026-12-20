// A thin strip under a chat header while its room is not live (spec C1.5): «اتصال بطيء — نحدّث كل ٣٠ ثانية» in fallback,
// the offline line while there is no connection; nothing while live. It opens and closes in height and fades over
// duration.feedback (180 ms) on the kit's out curve, keeping its last words while it closes; reduced motion only fades.
// Heard once by a screen reader when it appears.
import React, { useEffect, useState } from "react";
import { Animated, View } from "react-native";
import { duration, ease } from "../motion";
import { T, rtlRow } from "../internal";
import { useReduceMotion, useUITheme } from "../theme";

export function ConnectionStrip({ note, testID = "connection-strip" }: { note: string | null; testID?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [shown, setShown] = useState(note);
  const [height, setHeight] = useState(0);
  const [open] = useState(() => new Animated.Value(note ? 1 : 0));
  // New words show at once; the last words stay while the strip closes.
  if (note && note !== shown) setShown(note);
  useEffect(() => {
    // Height cannot run on the native driver; the strip is one short line, so the JS driver is cheap here.
    const run = Animated.timing(open, { toValue: note ? 1 : 0, duration: duration.feedback, easing: ease.out, useNativeDriver: false });
    run.start(({ finished }) => { if (finished && !note) setShown(null); });
    return () => run.stop();
  }, [note, open]);
  if (!shown) return null;
  return (
    <Animated.View testID={testID} style={{ overflow: "hidden", opacity: open,
      height: reduced || !height ? undefined : open.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) }}>
      <View onLayout={(event) => setHeight(Math.ceil(event.nativeEvent.layout.height))}
        style={[rtlRow, { gap: 8, paddingHorizontal: 16, paddingVertical: 6, backgroundColor: theme.warningSoft }]}>
        <View aria-hidden style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.warning }} />
        <T size={13} color={theme.warning} accessibilityLiveRegion="polite" style={{ flex: 1 }}>{shown}</T>
      </View>
    </Animated.View>
  );
}
