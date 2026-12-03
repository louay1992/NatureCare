import React, { useEffect, useRef } from "react";
import { BackHandler, Modal, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bell, X } from "lucide-react-native";
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue } from "react-native-reanimated";
import { timing } from "../../design/motion";
import { Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { IconButton, rtlRow } from "./controls";
import type { NoticeOrigin } from "./NotificationBell";
import { bellMode, pushStatus, useIconStyle, useSignal } from "../../design/icons";

// «متحرّك وتفاعلي»: what the bell's slash or warning mark means, in words (the classic centre is unchanged).
const modeLines = {
  muted: "تنبيهات الطلبات متوقفة على هذا الهاتف، ويمكنك تفعيلها من «حسابي».",
  denied: "إذن الإشعارات مرفوض في إعدادات الهاتف، فلا تصلك التنبيهات خارج التطبيق.",
} as const;

export function NotificationCenter({ origin, unread, close, children }: { origin?: NoticeOrigin; unread: number; close: () => void; children: React.ReactNode }) {
  const color = usePalette();
  const animatedIcons = useIconStyle() === "animated";
  const mode = bellMode(useSignal(pushStatus));
  const insets = useSafeAreaInsets();
  const viewport = useWindowDimensions();
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closing = useRef(false);
  const width = viewport.width - 16 - insets.left - insets.right;
  const height = viewport.height - insets.top - insets.bottom - 16;
  const left = 8 + insets.left;
  const top = 8 + insets.top;
  useEffect(() => { progress.set(timing(1, 340)); return () => clearTimeout(timer.current); }, [progress]);
  const backdrop = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const surface = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.12, 1], [0.3, 1, 1]),
    transform: [
      { translateX: (1 - progress.get()) * ((origin?.x ?? left) + (origin?.width ?? 48) / 2 - left - width / 2) },
      { translateY: (1 - progress.get()) * ((origin?.y ?? top) + (origin?.height ?? 48) / 2 - top - height / 2) },
      { scaleX: interpolate(progress.get(), [0, 1], [(origin?.width ?? 48) / width, 1]) },
      { scaleY: interpolate(progress.get(), [0, 1], [(origin?.height ?? 48) / height, 1]) },
    ],
  }));
  const content = useAnimatedStyle(() => ({ opacity: interpolate(progress.get(), [0, 0.55, 1], [0, 0, 1]) }));
  function dismiss() {
    if (closing.current) return;
    closing.current = true;
    progress.set(timing(0, 220));
    timer.current = setTimeout(close, reduced ? 0 : 220);
  }
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { dismiss(); return true; });
    return () => sub.remove();
  });
  return <Modal transparent statusBarTranslucent animationType="none" onRequestClose={dismiss}>
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, backdrop]}><Pressable accessibilityLabel="إغلاق الإشعارات" accessibilityRole="button" onPress={dismiss} style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim }]} /></Animated.View>
      {/* Transform the background only. A list measured inside a scaled view would cache
          the bell-sized width and keep its cards narrow after the animation ends. */}
      <Animated.View pointerEvents="none" style={[styles.surface, { left, top, width, height, backgroundColor: color.ivory, borderColor: color.line }, surface]} />
      <Animated.View style={[styles.surface, { left, top, width, height, borderColor: color.line }, content]}>
        <View style={styles.fill}>
          <View style={[styles.header, { borderColor: color.line, backgroundColor: color.surface }]}>
            <View style={[styles.mark, { backgroundColor: color.brandSoft }]}><Bell color={color.brand} size={24} /></View>
            <View style={styles.fill}><Txt kind="heading" accessibilityRole="header">الإشعارات</Txt><Txt kind="caption" tone="soft">{unread ? `${unread} غير مقروء` : "كل إشعاراتك مقروءة"}</Txt>
              {animatedIcons && mode !== "on" && <Txt kind="caption" tone={mode === "denied" ? "warning" : "soft"} testID="bell-mode-note">{modeLines[mode]}</Txt>}</View>
            <IconButton icon={X} label="إغلاق مركز الإشعارات" onPress={dismiss} />
          </View>
          {children}
        </View>
      </Animated.View>
    </View>
  </Modal>;
}
const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  surface: { position: "absolute", borderRadius: 24, borderWidth: 1, overflow: "hidden" },
  header: { ...rtlRow, padding: space.md, gap: space.md, borderBottomWidth: 1 },
  mark: { width: 44, height: 44, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
