// Toasts: short confirmations and warnings that do not interrupt. They drop in from the top under the status bar,
// stack up to three, carry an animated state icon, an optional action (e.g. «تراجع») and leave faster than they came.
// Tap to dismiss; screen readers hear them politely. Problems stay until dismissed when they carry an action.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { StateGlyph } from "./StateGlyph";
import { duration, ease, native } from "./motion";
import { meaningColors, useReduceMotion, useUITheme, type Meaning } from "./theme";

export type ToastInput = { title: string; message?: string; meaning?: Meaning; action?: { label: string; onPress: () => void }; durationMs?: number;
  /** Drops the notice this far below the top (a hint about the screen, kept under its header's Back and title). */
  below?: number };
type Item = ToastInput & { id: number };
type Api = { show: (toast: ToastInput) => number; dismiss: (id: number) => void };

const ToastContext = createContext<Api>({ show: () => 0, dismiss: () => {} });
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children, topInset = 0 }: { children: ReactNode; topInset?: number }) {
  const [items, setItems] = useState<Item[]>([]);
  const next = useRef(1);
  const dismiss = useCallback((id: number) => setItems(list => list.filter(item => item.id !== id)), []);
  const show = useCallback((toast: ToastInput) => {
    const id = next.current++;
    setItems(list => [...list.slice(-2), { ...toast, id }]);
    return id;
  }, []);
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <View pointerEvents="box-none" style={{ position: "absolute", top: topInset + 8, left: 12, right: 12, gap: 8, zIndex: 1000, elevation: 1000 }}>
        {items.map(item => <View key={item.id} pointerEvents="box-none" style={item.below ? { marginTop: item.below } : undefined}><ToastCard item={item} onDone={() => dismiss(item.id)} /></View>)}
      </View>
    </ToastContext.Provider>
  );
}

function ToastCard({ item, onDone }: { item: Item; onDone: () => void }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const meaning = item.meaning || "done";
  const colors = meaningColors(theme, meaning);
  const enter = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const leaving = useRef(false);
  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    if (reduced) { onDone(); return; }
    Animated.timing(enter, { toValue: 0, duration: duration.exit, easing: ease.out, useNativeDriver: native }).start(() => onDone());
  }, [enter, onDone, reduced]);
  useEffect(() => {
    if (!reduced) Animated.timing(enter, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }).start();
    const sticky = meaning === "problem" && item.action;
    const timer = sticky ? undefined : setTimeout(leave, item.durationMs ?? duration.toast);
    return () => { if (timer) clearTimeout(timer); };
  }, [enter, leave, reduced, meaning, item.action, item.durationMs]);
  return (
    <Animated.View accessibilityLiveRegion="polite" accessibilityRole="alert" style={{
      opacity: enter,
      transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) },
        { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
      backgroundColor: theme.surface, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.line,
      borderRightWidth: 4, borderRightColor: colors.ink,
      shadowColor: "#08341d", shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 6,
    }}>
      <Pressable onPress={leave} accessibilityHint="اضغط للإخفاء" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 14 }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.fill, alignItems: "center", justifyContent: "center" }}>
          <StateGlyph meaning={meaning} size={22} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ color: theme.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? undefined : "700", fontSize: 15, lineHeight: 22, textAlign: "right", writingDirection: "rtl" }}>{item.title}</Text>
          {!!item.message && <Text numberOfLines={3} style={{ color: theme.inkSoft, fontFamily: theme.font.regular, fontSize: 13, lineHeight: 20, textAlign: "right", writingDirection: "rtl" }}>{item.message}</Text>}
        </View>
        {item.action && (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { item.action?.onPress(); leave(); }}
            style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 12, borderRadius: theme.radius.sm, justifyContent: "center",
              backgroundColor: pressed ? colors.fill : "transparent", transform: [{ scale: pressed ? 0.97 : 1 }] })}>
            <Text style={{ color: colors.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? undefined : "700", fontSize: 14 }}>{item.action.label}</Text>
          </Pressable>
        )}
      </Pressable>
    </Animated.View>
  );
}
