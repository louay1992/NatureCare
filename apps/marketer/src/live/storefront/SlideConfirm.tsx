import React, { useMemo, useState } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import { ChevronLeft } from "lucide-react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Txt } from "../../design/kit";
import { timing } from "../../design/motion";
import { themedStyles, usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";

export function SlideConfirm({ label, disabled, confirm }: { label: string; disabled: boolean; confirm: () => void }) {
  const styles = useStyles();
  const color = usePalette();
  const [width, setWidth] = useState(0);
  const offset = useSharedValue(0);
  const track = Math.max(0, width - touch - 8);
  const responder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, move) => !disabled && track > 30 && move.dx < -12 && Math.abs(move.dx) > Math.abs(move.dy),
    onPanResponderMove: (_, move) => offset.set(Math.max(-track, Math.min(0, move.dx))),
    onPanResponderRelease: (_, move) => {
      offset.set(timing(0, 160));
      if (!disabled && move.dx <= -track * 0.82) confirm();
    },
    onPanResponderTerminate: () => offset.set(timing(0, 160)),
  }), [confirm, disabled, offset, track]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" {...responder.panHandlers}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} style={[styles.track, disabled && styles.disabled]}>
      <Txt kind="small" tone="brand" style={styles.label}>{label}</Txt>
      <Animated.View style={[styles.thumb, thumb]}><ChevronLeft color={color.onBrand} size={24} /></Animated.View>
    </View>
  );
}
const useStyles = themedStyles((color) => StyleSheet.create({
  track: { minHeight: touch + 8, borderRadius: radius.pill, backgroundColor: color.brandSoft, justifyContent: "center", paddingHorizontal: touch + space.sm, overflow: "hidden" },
  thumb: { position: "absolute", right: 4, width: touch, height: touch, borderRadius: radius.pill, backgroundColor: color.brand, alignItems: "center", justifyContent: "center" },
  label: { textAlign: "center" },
  disabled: { opacity: 0.55 },
}));
