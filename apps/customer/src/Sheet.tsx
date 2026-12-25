// The customer app's bottom sheet: it rises from the bottom edge, follows the finger on its handle and is let go by speed
// or distance (the kit's sheet rules): let go short of that, it settles back at the speed the finger left it. It closes on the scrim, Escape and its ✕, and gives the focus back to what opened it.
// On a wide window it is a panel in the middle. Its opening can be turned back at any moment: one value moves it, from
// wherever it is.
import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { curve } from "@naturecare/ui/src/motion";
import { KeyboardRoom } from "@naturecare/ui/src/KeyboardRoom";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { useLayer } from "./history";
import { useDialogFocus } from "./useDialogFocus";
import { motion, round, type ViewNode } from "./identity";
import { Over } from "./Over";
import { IconButton, T, rtlRow } from "./ui";

const drawer = Easing.bezier(...curve.drawer), out = Easing.bezier(...curve.out);

function clock() { "worklet"; return Date.now(); }

export function Sheet({ open, close, title, children, footer, testID, tall = false }: {
  open: boolean; close: () => void; title: string; children: ReactNode; /** Stays under the scrolling part, above the keyboard and the phone's own bar. */
  footer?: ReactNode; testID?: string; /** The whole height at once (a long list), instead of its content's. */ tall?: boolean;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { height: window, width } = useWindowDimensions();
  const wide = width >= 720;
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  // 0 closed, 1 open; the finger's own distance (px) on top of it.
  const shown = useSharedValue(0), pull = useSharedValue(0), held = useSharedValue(0), tallness = useSharedValue(window), moved = useSharedValue(0);
  const panel = useRef<ViewNode>(null);
  useLayer(open, close);
  useDialogFocus(open, close, panel);
  const gone = useCallback(() => setMounted(false), []);
  useEffect(() => {
    if (!mounted) return;
    if (open) { pull.set(withTiming(0, { duration: motion.state, easing: out })); shown.set(withTiming(1, { duration: reduced ? 120 : motion.sheet, easing: drawer })); return; }
    shown.set(withTiming(0, { duration: reduced ? 100 : motion.sheetOut, easing: out }));
    // On a clock: a page the browser stopped drawing never holds a closed sheet over the store.
    const timer = setTimeout(gone, motion.sheetOut + 40);
    return () => clearTimeout(timer);
  }, [open, mounted, reduced, shown, pull, gone]);
  const drag = useMemo(() => Gesture.Pan().activeOffsetY([-8, 8]).onStart(() => {
      // Caught on its way up or back: it is taken from where it is on screen, and stays the finger's from there.
      const at = (1 - shown.get()) * tallness.get() + pull.get();
      cancelAnimation(shown); cancelAnimation(pull);
      shown.set(1); held.set(at); pull.set(at);
    })
    .onUpdate((e) => { moved.set(clock()); const y = held.get() + e.translationY; pull.set(y > 0 ? y : y * 0.12); })
    .onEnd((e) => {
      // A finger that stopped has no speed, though the browser still reports that of its last move.
      const speed = clock() - moved.get() > 80 ? 0 : e.velocityY;
      const lands = pull.get() + (speed / 1000) * 0.998 / (1 - 0.998) * 0.4;
      if (pull.get() > 0 && lands > tallness.get() / 2) scheduleOnRN(close);
      else pull.set(withSpring(0, { duration: motion.sheet, dampingRatio: 1, velocity: speed }));
    }), [close, shown, pull, held, tallness, moved]);
  const move = useAnimatedStyle(() => ({
    opacity: reduced || wide ? shown.get() : 1,
    transform: [{ translateY: reduced ? pull.get() : wide ? (1 - shown.get()) * 16 + pull.get() : (1 - shown.get()) * tallness.get() + pull.get() }],
  }));
  const dim = useAnimatedStyle(() => ({ opacity: shown.get() * (1 - Math.max(0, pull.get()) / (tallness.get() * 1.6)) }));
  if (!mounted) return null;
  return (
    // The keyboard takes room from the sheet, never covers it: its field and its button stay above it.
    <Over><KeyboardRoom reveal behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ position: Platform.OS === "web" ? ("fixed" as never) : "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 40, justifyContent: wide ? "center" : "flex-end", alignItems: "center" }}
      pointerEvents={open ? "auto" : "none"} testID={testID}>
      <Animated.View style={[{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: theme.scrim }, dim]}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityRole="button" accessibilityLabel={`إغلاق ${title}`} tabIndex={-1} />
      </Animated.View>
      <Animated.View ref={panel} accessibilityViewIsModal accessibilityRole={"dialog" as never} accessibilityLabel={title} tabIndex={-1}
        onLayout={(e) => { tallness.set(e.nativeEvent.layout.height); }}
        style={[{ width: "100%", flexShrink: 1, maxWidth: wide ? 520 : undefined, backgroundColor: theme.surface, maxHeight: window * (wide ? 0.86 : 0.92), ...(tall ? { height: window * (wide ? 0.86 : 0.92) } : {}),
          borderTopLeftRadius: round.sheet, borderTopRightRadius: round.sheet, ...(wide ? { borderRadius: round.sheet } : {}), outlineStyle: "none" } as never, move]}>
        {/* Pulled a little too high, it shows more of itself under its edge, never the page behind. */}
        {!wide && <View pointerEvents="none" style={{ position: "absolute", top: "100%", left: 0, right: 0, height: 120, backgroundColor: theme.surface }} />}
        <GestureDetector gesture={drag}>
          <View style={{ touchAction: "none", cursor: "grab" } as never}>
            {!wide && <View style={{ alignItems: "center", paddingTop: 8 }}><View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: theme.line }} /></View>}
            <View style={[rtlRow, { justifyContent: "space-between", gap: 8, paddingHorizontal: 16, paddingTop: wide ? 12 : 4, paddingBottom: 8 }]}>
              <T size={18} bold accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
              <IconButton label="إغلاق" onPress={close} testID={testID && `${testID}-close`}><X size={20} color={theme.ink} /></IconButton>
            </View>
          </View>
        </GestureDetector>
        <ScrollView style={{ flexGrow: tall ? 1 : 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 + (footer ? 0 : insets.bottom), gap: 16 }}>{children}</ScrollView>
        {!!footer && <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 + insets.bottom, borderTopWidth: 1, borderTopColor: theme.line }}>{footer}</View>}
      </Animated.View>
    </KeyboardRoom></Over>
  );
}
