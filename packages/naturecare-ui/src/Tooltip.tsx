// A tooltip names an icon or explains a value. Long press (or press, for "i" buttons) shows a small bubble above the
// target, pointing at it; it pops in from the target (the arrow's tip) and fades after a moment. It stays on screen at
// narrow widths and flips below the target near the top edge. The child keeps its own press behaviour.
import React, { cloneElement, isValidElement, useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { Animated, Modal, Pressable, View, useWindowDimensions, type LayoutRectangle } from "react-native";
import { Text } from "./internal";
import { landRun } from "./readableFade";
import { useLayerBack } from "./layerBack";
import { duration, ease, native } from "./motion";
import { tooltipOrigin } from "./trackMath";
import { useReduceMotion, useUITheme } from "./theme";

type Props = { label: string; children: ReactElement<any>; trigger?: "longPress" | "press"; maxWidth?: number };

export function Tooltip({ label, children, trigger = "longPress", maxWidth = 240 }: Props) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const window = useWindowDimensions();
  // measureInWindow lives on the host instance; the View element type differs between React Native versions.
  const anchor = useRef<any>(null);
  const [rect, setRect] = useState<LayoutRectangle | null>(null);
  const [bubble, setBubble] = useState({ width: 0, height: 0 });
  const appear = useRef(new Animated.Value(0)).current;
  const hide = useCallback(() => {
    landRun(Animated.timing(appear, { toValue: 0, duration: reduced ? 0 : duration.exit, easing: ease.out, useNativeDriver: native }), () => setRect(null), duration.exit);
  }, [appear, reduced]);
  // The browser's Back hides an open tip, like Android's Back.
  useLayerBack(!!rect, hide);
  const open = useCallback(() => {
    anchor.current?.measureInWindow((x: number, y: number, width: number, height: number) => setRect({ x, y, width, height }));
  }, []);
  useEffect(() => {
    if (!rect) return;
    appear.setValue(reduced ? 1 : 0);
    const settle = reduced ? undefined : landRun(Animated.timing(appear, { toValue: 1, duration: duration.feedback, easing: ease.pop, useNativeDriver: native }), () => appear.setValue(1), duration.feedback);
    const timer = setTimeout(hide, 2600);
    return () => { clearTimeout(timer); settle?.(); };
  }, [rect, appear, reduced, hide]);
  if (!isValidElement(children)) return children;
  const child = cloneElement(children as ReactElement<any>, {
    accessibilityHint: (children.props as any).accessibilityHint || label,
    ...(trigger === "press" ? { onPress: (e: unknown) => { (children.props as any).onPress?.(e); open(); } }
      : { onLongPress: (e: unknown) => { (children.props as any).onLongPress?.(e); open(); }, delayLongPress: 350 }),
  } as any);
  const below = rect ? rect.y < bubble.height + 24 : false;
  const left = rect ? Math.min(Math.max(8, rect.x + rect.width / 2 - bubble.width / 2), window.width - bubble.width - 8) : 0;
  const top = rect ? (below ? rect.y + rect.height + 10 : rect.y - bubble.height - 10) : 0;
  const arrowLeft = rect ? Math.min(Math.max(12, rect.x + rect.width / 2 - left - 6), bubble.width - 24) : 0;
  return (
    <>
      <View ref={anchor} collapsable={false}>{child}</View>
      <Modal transparent visible={!!rect} onRequestClose={hide} animationType="none" statusBarTranslucent>
        <Pressable style={{ flex: 1 }} onPress={hide} accessibilityLabel="إغلاق التلميح">
          <Animated.View accessibilityRole="text" accessibilityLiveRegion="polite"
            onLayout={e => setBubble({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
            style={{ position: "absolute", top, left, maxWidth: Math.min(maxWidth, window.width - 16), opacity: appear,
              // It grows from its arrow's tip, which points at the target, even when the bubble is held off the screen's
              // edge and the arrow sits off its centre.
              transformOrigin: tooltipOrigin(arrowLeft, below),
              transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [below ? -6 : 6, 0] }) },
                { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }}>
            <View style={{ backgroundColor: theme.ink, borderRadius: theme.radius.sm, borderCurve: "continuous", paddingHorizontal: 12, paddingVertical: 8 }}>
              <Text style={{ color: theme.surface, fontFamily: theme.font.regular, fontSize: 13, lineHeight: 20, textAlign: "right", writingDirection: "rtl" }}>{label}</Text>
            </View>
            <View style={{ position: "absolute", left: arrowLeft, width: 12, height: 12, backgroundColor: theme.ink, transform: [{ rotate: "45deg" }],
              ...(below ? { top: -5 } : { bottom: -5 }) }} />
          </Animated.View>
        </Pressable>
      </Modal>
    </>
  );
}
