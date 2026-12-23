// Form pieces for signing in and confirming an order: a labelled field that says what is wrong under it, and a sheet that
// rises from the bottom on a phone and slides in from the side on a wide screen (the cart's own motion).
import React, { useEffect, useState, type ReactNode } from "react";
import { Animated, Pressable, TextInput, View, useWindowDimensions, type TextInputProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { IconButton, T, rtlRow } from "./ui";

export function Field({ label, value, onChange, error, hint, testID, ...input }: {
  label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; testID?: string;
} & Omit<TextInputProps, "value" | "onChangeText" | "onChange">) {
  const theme = useUITheme();
  const id = `${testID ?? label}-label`;
  return (
    <View style={{ gap: 6 }}>
      <T size={14} bold nativeID={id}>{label}</T>
      <TextInput value={value} onChangeText={onChange} accessibilityLabel={label} accessibilityLabelledBy={id} testID={testID}
        placeholderTextColor={theme.inkSoft} aria-invalid={!!error}
        {...input}
        style={[{ minHeight: 50, borderRadius: theme.radius.md, borderWidth: error ? 2 : 1, borderColor: error ? theme.danger : theme.line,
          backgroundColor: theme.surface, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: theme.ink, textAlign: "right",
          fontFamily: theme.font.regular }, input.style]} />
      {error ? <T size={13} color={theme.danger} accessibilityLiveRegion="polite" testID={testID && `${testID}-error`}>{error}</T>
        : hint ? <T size={12} color={theme.inkSoft}>{hint}</T> : null}
    </View>
  );
}

export function Sheet({ open, close, title, children, testID }: {
  open: boolean; close: () => void; title: string; children: ReactNode; testID?: string;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const [shown] = useState(() => new Animated.Value(open ? 1 : 0));
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    const run = Animated.timing(shown, { toValue: open ? 1 : 0, duration: reduced ? 120 : open ? duration.screen : duration.exit, easing: open ? ease.drawer : ease.out, useNativeDriver: native });
    if (open) return landRun(run, () => shown.setValue(1), duration.screen);
    // Unseen and still mounted, it would keep every touch of the page: it goes even if its exit never reports.
    return landRun(run, () => setMounted(false), duration.exit);
  }, [open, shown, reduced]);
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);
  if (!mounted) return null;
  const side = width >= 840;
  const rise = shown.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : side ? 0 : 40, 0] });
  const slide = shown.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : side ? -40 : 0, 0] });
  return (
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} testID={testID}>
      <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: theme.scrim, opacity: shown }}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel={`إغلاق ${title}`} accessibilityRole="button" />
      </Animated.View>
      <Animated.View accessibilityViewIsModal accessibilityRole={"dialog" as never} accessibilityLabel={title}
        style={[{ position: "absolute", backgroundColor: theme.surface, opacity: shown, transform: [{ translateY: rise }, { translateX: slide }] },
          side ? { top: 0, bottom: 0, left: 0, width: 440, borderTopRightRadius: theme.radius.lg, borderBottomRightRadius: theme.radius.lg }
            : { left: 0, right: 0, bottom: 0, maxHeight: height * 0.92, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg }]}>
        <View style={[rtlRow, { justifyContent: "space-between", padding: 16, gap: 8, borderBottomWidth: 1, borderBottomColor: theme.line }]}>
          <T size={18} bold accessibilityRole="header">{title}</T>
          <IconButton label={`إغلاق ${title}`} onPress={close} testID={testID && `${testID}-close`}><X size={22} color={theme.ink} /></IconButton>
        </View>
        <View style={{ padding: 16, paddingBottom: 16 + insets.bottom, gap: 14, flexShrink: 1 }}>{children}</View>
      </Animated.View>
    </View>
  );
}
