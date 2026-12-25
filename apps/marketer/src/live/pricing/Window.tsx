// The full-screen window of pricing and of the store's desks (a long edit on a phone). It opens from the button that asked for it and closes back
// into it, over the gallery that stays mounted underneath with its search, category and place in the list.
// Motion (docs/motion-map.ar.md, «التسعير»): 280 ms in from the button, 200 ms out, transform and opacity only; reduced
// motion fades.
import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Keyboard, Modal, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { cubicBezier, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronRight } from "lucide-react-native";
import { KeyboardRoom, ToastLayer } from "@naturecare/ui";
import { curve, duration } from "@naturecare/ui/src/motion";
import { ActionPressable } from "../../design/ActionPressable";
import { Txt } from "../../design/kit";
import { EASE_OUT, ReduceMotion, useReducedMotionSetting } from "../../design/motion";
import { usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";
import { WEB_COLUMN } from "../../design/webColumn";
import { rtlRow } from "../storefront/controls";
import { useWebBack } from "../web/history";

const TURN = cubicBezier(...curve.out);
export type Origin = { x: number; y: number };
export type WindowHandle = { close: () => void };

/** Its children open from the button that asked for them, and close back into it. */
export function SourcePage({ origin, onClosed, ref, children }: { origin?: Origin | null; onClosed: () => void; ref?: React.Ref<WindowHandle>; children: React.ReactNode }) {
  const c = usePalette(), reduced = useReducedMotionSetting();
  const { width, height } = useWindowDimensions();
  const open = useSharedValue(0), leaving = useRef(false);
  const [closing, setClosing] = useState(false);
  useEffect(() => { open.set(withTiming(1, { duration: reduced ? duration.press : duration.enter, easing: EASE_OUT, reduceMotion: ReduceMotion.Never })); }, [open, reduced]);
  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    // A page on its way out takes no tap: a late one would land on «تطبيق» while it fades.
    setClosing(true);
    Keyboard.dismiss();
    const ms = reduced ? duration.press : duration.exit;
    open.set(withTiming(0, { duration: ms, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
    // A timer and not the animation's own report, which a phone can lose.
    setTimeout(onClosed, ms);
  }, [onClosed, open, reduced]);
  useImperativeHandle(ref, () => ({ close }), [close]);
  const from: [string, string, number] = [`${origin ? Math.round(origin.x / width * 100) : 50}%`, `${origin ? Math.round(origin.y / height * 100) : 30}%`, 0];
  const page = useAnimatedStyle(() => {
    const p = open.get();
    return { opacity: p, transform: reduced ? [] : [{ translateY: (1 - p) * 12 }, { scale: 0.95 + 0.05 * p }] };
  });
  return <Animated.View pointerEvents={closing ? "none" : undefined} style={[styles.fill, { backgroundColor: c.ivory, transformOrigin: from }, page]}>{children}</Animated.View>;
}

/** The same page in a window of its own, over the gallery. Back of the system, the browser or a screen reader's escape
 *  asks `onBack` first. */
export function PricingWindow({ label, testID = "pricing-window", onBack, children, ...page }: { label: string; testID?: string; onBack: () => void; origin?: Origin | null; onClosed: () => void; ref?: React.Ref<WindowHandle>; children: React.ReactNode }) {
  useWebBack(true, onBack);
  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onBack} aria-label={label}>
      <GestureHandlerRootView style={styles.fill}>
        <SourcePage {...page}>
          <SafeAreaView style={[styles.fill, Platform.OS === "web" && styles.column]} accessibilityViewIsModal onAccessibilityEscape={onBack} testID={testID}>
            <KeyboardRoom reveal style={styles.fill}>{children}</KeyboardRoom>
          </SafeAreaView>
        </SourcePage>
        <ToastLayer />
      </GestureHandlerRootView>
    </Modal>
  );
}

/** The arrow of a choice that opens in its place: it turns with it, and turns back from wherever it is on a fast second tap. */
export function Turning({ open, children }: { open: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotionSetting();
  return <Animated.View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }], transitionProperty: "transform", transitionDuration: reduced ? 0 : duration.feedback, transitionTimingFunction: TURN }}>{children}</Animated.View>;
}

export function PageHead({ title, note, onBack, trailing, testID = "pricing-back" }: { title: string; note?: string; testID?: string; onBack: () => void; trailing?: React.ReactNode }) {
  const c = usePalette();
  return (
    <View style={styles.head}>
      <ActionPressable testID={testID} accessibilityRole="button" accessibilityLabel="رجوع" onPress={onBack}
        style={({ pressed }) => [styles.back, { backgroundColor: pressed ? c.brandSoft : c.surfaceAlt }]}>
        <ChevronRight size={24} color={c.brand} aria-hidden />
      </ActionPressable>
      <View style={styles.fill}>
        <Txt kind="heading" accessibilityRole="header" numberOfLines={2}>{title}</Txt>
        {!!note && <Txt kind="small" tone="soft" numberOfLines={1}>{note}</Txt>}
      </View>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { width: "100%", maxWidth: WEB_COLUMN, alignSelf: "center" },
  head: { ...rtlRow, gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  back: { width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
});
