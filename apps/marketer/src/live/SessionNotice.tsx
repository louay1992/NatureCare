// A short result over the signed-in app that does not move its layout: Google linked from «حسابي» after the browser
// came back from Google's page (google.ts completeGoogleReturn). It drops in from the top, stays long enough to read,
// and leaves on its own or with «إغلاق». Reduced motion: it appears and leaves without moving.
import React, { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Landing } from "@naturecare/ui";
import Animated, { FadeOut, ReduceMotion } from "react-native-reanimated";
import { X } from "lucide-react-native";
import { Banner } from "../design/kit";
import { usePalette } from "../design/Theme";
import { space, touch } from "../design/tokens";
import type { AuthNotice } from "./AuthScreen";

export function SessionNotice({ notice, onDone, after = 6500 }: { notice: AuthNotice; onDone: () => void; after?: number }) {
  const color = usePalette();
  useEffect(() => {
    const timer = setTimeout(onDone, after);
    return () => clearTimeout(timer);
  }, [notice, onDone, after]);
  return <Animated.View testID="session-notice" style={styles.layer} pointerEvents="box-none"
    exiting={FadeOut.duration(160).reduceMotion(ReduceMotion.System)}><Landing from="above" ms={240} style={styles.arrive} pointerEvents="box-none">
    <View style={[styles.card, { backgroundColor: color.surface, borderColor: color.line }]}>
      <View style={styles.message}><Banner tone={notice.tone} message={notice.message} animate={false} /></View>
      <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={onDone} hitSlop={8} style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
        <X size={18} color={color.inkSoft} aria-hidden />
      </Pressable>
    </View>
  </Landing></Animated.View>;
}

const styles = StyleSheet.create({
  layer: { position: "absolute", top: space.sm, left: space.md, right: space.md, zIndex: 20 },
  arrive: { alignItems: "center" },
  card: { width: "100%", maxWidth: 520, flexDirection: "row-reverse", alignItems: "center", gap: space.xs, padding: space.xs,
    borderRadius: 18, borderWidth: 1, boxShadow: "0 10px 28px rgba(10,40,24,0.14)" },
  message: { flex: 1, minWidth: 0 },
  close: { width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: touch / 2 },
  pressed: { opacity: 0.6 },
});
