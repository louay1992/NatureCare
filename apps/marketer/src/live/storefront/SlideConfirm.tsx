import React, { useEffect, useMemo, useState } from "react";
import { PanResponder, Platform, StyleSheet, View, type PointerEvent } from "react-native";
import { ChevronLeft, Send } from "lucide-react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Txt } from "../../design/kit";
import { timing } from "../../design/motion";
import { themedStyles, usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";

export function SlideConfirm({ label, disabled, busy, confirm }: { label: string; disabled: boolean; busy: boolean; confirm: () => void }) {
  const styles = useStyles();
  const color = usePalette();
  const [width, setWidth] = useState(0);
  const offset = useSharedValue(0);
  const track = Math.max(0, width - touch - 8);
  useEffect(() => {
    offset.set(timing(busy ? -track : 0, busy ? 230 : 160));
  }, [busy, offset, track]);
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !disabled && track > 30,
    onPanResponderMove: (_, move) => offset.set(Math.max(-track, Math.min(0, move.dx))),
    onPanResponderRelease: (_, move) => {
      if (!disabled && move.dx <= -track * 0.82 && Math.abs(move.dx) > Math.abs(move.dy)) confirm();
      else offset.set(timing(0, 160));
    },
    onPanResponderTerminate: () => offset.set(timing(0, 160)),
  }), [confirm, disabled, offset, track]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  const trace = useAnimatedStyle(() => ({ width: -offset.get() }));
  const holdWebPointer = (event: PointerEvent) => {
    if (disabled || track <= 30 || event.nativeEvent.button !== 0) return;
    (event.currentTarget as unknown as Element).setPointerCapture?.(event.nativeEvent.pointerId);
  };

  return (
    <View testID="pickup-slide" accessibilityElementsHidden={!busy} importantForAccessibility={busy ? "yes" : "no-hide-descendants"}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} style={[styles.track, disabled && !busy && styles.disabled]}>
      <Animated.View pointerEvents="none" style={[styles.trace, trace]} />
      <Txt kind="small" tone="brand" accessibilityLiveRegion="polite" style={styles.label}>{busy ? "جارٍ إرسال الطلب…" : label}</Txt>
      <Animated.View {...responder.panHandlers} testID="pickup-slide-thumb" style={[styles.thumb, thumb]}
        onPointerDown={Platform.OS === "web" ? holdWebPointer : undefined}>
        {busy ? <Send color={color.onBrand} size={20} aria-hidden style={{ transform: [{ scaleX: -1 }] }} /> : <ChevronLeft color={color.onBrand} size={24} aria-hidden />}
      </Animated.View>
    </View>
  );
}
const useStyles = themedStyles((color) => StyleSheet.create({
  track: { minHeight: touch + 8, borderRadius: radius.pill, backgroundColor: color.brandSoft, justifyContent: "center", paddingHorizontal: touch + space.sm, overflow: "hidden" },
  trace: { position: "absolute", right: touch / 2, height: 3, bottom: space.xs, borderRadius: radius.pill, backgroundColor: color.brand, opacity: 0.35 },
  thumb: { position: "absolute", right: 4, width: touch, height: touch, borderRadius: radius.pill, backgroundColor: color.brand, alignItems: "center", justifyContent: "center" },
  label: { textAlign: "center" },
  disabled: { opacity: 0.55 },
}));
