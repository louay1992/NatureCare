// Small pieces the store's screens share, on top of the kit (@naturecare/ui): the page frame, buttons, chips, the search
// field, her photos, and the honest line that says what this build is.
import React, { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Image, Platform, Pressable, TextInput, View, useWindowDimensions, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Heart, Search, X } from "lucide-react-native";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { T, rtlRow } from "@naturecare/ui/src/internal";
import { duration, ease, native, pressTo } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { NatureCareFlower } from "@naturecare/ui/src/Flower";
import { photoUrl } from "./api";
import { config } from "./config";
import { leaf, round } from "./identity";

export { T, rtlRow };

/** The widest a page reads at; wider screens centre it. */
export const PAGE_MAX = 1180;
export const MARGIN = 16;

export function usePageWidth() {
  const { width } = useWindowDimensions();
  return Math.min(width, PAGE_MAX) - MARGIN * 2;
}

/** A pressable that answers the finger at once (0.97 in 120ms, back in 180ms, as the kit's presses) and keeps a
 *  44-point target. */
export function Press({ onPress, label, hint, children, style, disabled, testID, selected }: {
  onPress: () => void; label: string; hint?: string; children: ReactNode; style?: ViewStyle; disabled?: boolean; testID?: string; selected?: boolean;
}) {
  const reduced = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled, selected }} {...isOn(selected)} testID={testID} hitSlop={4}
      onPressIn={() => pressTo(scale, 0.97, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.feedback, reduced)}>
      <Animated.View style={[{ minHeight: 44, justifyContent: "center", opacity: disabled ? 0.5 : 1, transform: [{ scale }] }, style]}>{children}</Animated.View>
    </Pressable>
  );
}

/** A button that is on: React Native Web does not pass accessibilityState on, so a browser's screen reader is told here. */
export const isOn = (on?: boolean) => (Platform.OS === "web" && on != null ? { "aria-pressed": on } as object : {});

/** For a control whose body must hold still (a tab, the end of a stepper): only its icon answers the finger. */
export function PressIcon({ pressed, to = 0.86, children }: { pressed: boolean; to?: number; children: ReactNode }) {
  const reduced = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => { pressTo(scale, pressed ? to : 1, pressed ? duration.press : duration.feedback, reduced); }, [pressed, to, scale, reduced]);
  return <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>;
}

/** ♡: it fills with one small pop the moment she keeps a product; taking it back is quiet, and a card drawn again is still. */
export function SaveHeart({ saved, size, idle }: { saved: boolean; size: number; idle: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const was = useRef(saved);
  useEffect(() => {
    if (was.current === saved) return;
    was.current = saved;
    if (!saved || reduced) { scale.setValue(1); return; }
    scale.setValue(0.8);
    return landRun(Animated.timing(scale, { toValue: 1, duration: duration.enter, easing: ease.pop, useNativeDriver: native }), () => scale.setValue(1), duration.enter);
  }, [saved, reduced, scale]);
  return <Animated.View style={{ transform: [{ scale }] }}><Heart size={size} color={saved ? theme.danger : idle} fill={saved ? theme.danger : "none"} /></Animated.View>;
}

export function PrimaryButton({ label, beside, onPress, disabled, icon, testID, hint, tone = "brand" }: {
  label: string; /** What the press comes to (an amount): beside the words, or under them when there is no room. */ beside?: string;
  onPress: () => void; disabled?: boolean; icon?: ReactNode; testID?: string; hint?: string; tone?: "brand" | "soft";
}) {
  const theme = useUITheme();
  const soft = tone === "soft", color = soft ? theme.brand : theme.onBrand;
  return (
    <Press onPress={onPress} label={beside ? `${label}، ${beside}` : label} hint={hint} disabled={disabled} testID={testID}
      style={{ minHeight: 52, ...leaf(round.button + 2), paddingHorizontal: beside ? 8 : 20, backgroundColor: soft ? theme.brandSoft : theme.brand, alignItems: "center" }}>
      <View style={[rtlRow, { columnGap: 8, justifyContent: "center", flexWrap: beside ? "wrap" : "nowrap" }]}>
        {icon}
        <T size={16} bold center color={color} style={beside ? { lineHeight: 22 } : undefined}>{label}</T>
        {!!beside && <T size={16} bold center color={color} numberOfLines={1} style={{ lineHeight: 22 }}>{beside}</T>}
      </View>
    </Press>
  );
}

export function IconButton({ label, onPress, children, testID, tone = "surface" }: {
  label: string; onPress: () => void; children: ReactNode; testID?: string; tone?: "surface" | "glass";
}) {
  const theme = useUITheme();
  return (
    <Press onPress={onPress} label={label} testID={testID}
      style={{ width: 44, height: 44, ...leaf(16), alignItems: "center", backgroundColor: tone === "glass" ? "rgba(255,255,255,0.94)" : theme.surfaceAlt }}>
      {children}
    </Press>
  );
}

export function Chip({ label, selected, onPress, testID }: { label: string; selected?: boolean; onPress: () => void; testID?: string }) {
  const theme = useUITheme();
  return (
    <Press onPress={onPress} label={label} selected={selected} testID={testID}
      style={{ minHeight: 44, ...leaf(round.button), paddingHorizontal: 14, borderWidth: 1, borderColor: selected ? theme.brand : theme.line,
        backgroundColor: selected ? theme.brand : theme.surface }}>
      <T size={14} bold={selected} color={selected ? theme.onBrand : theme.ink} numberOfLines={1}>{label}</T>
    </Press>
  );
}

export function SearchField({ value, onChange, placeholder, testID, submit, take }: { value: string; onChange: (v: string) => void; placeholder: string; testID?: string; submit?: () => void;
  /** She was typing in another page's field when this one took its place: the keyboard stays up. */ take?: boolean }) {
  const theme = useUITheme();
  const [focused, setFocused] = useState(false);
  const field = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [first] = useState(take);
  useLayoutEffect(() => { if (first) field.current?.focus(); }, [first]);
  return (
    <View style={[rtlRow, { gap: 8, height: 48, ...leaf(round.field), paddingHorizontal: focused ? 12 : 13, backgroundColor: theme.surfaceAlt,
      borderWidth: focused ? 2 : 1, borderColor: focused ? theme.brand : theme.surfaceAlt }]}>
      <Search size={20} color={theme.inkSoft} />
      <TextInput ref={field} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={theme.inkSoft} testID={testID}
        accessibilityLabel={placeholder} returnKeyType="search" enterKeyHint="search" autoCorrect={false} onSubmitEditing={submit} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={{ flex: 1, minWidth: 0, width: "100%", minHeight: 44, fontSize: 16, color: theme.ink, textAlign: "right", writingDirection: "rtl",
          fontFamily: theme.font.regular, outlineStyle: "none" } as never} />
      {!!value && <Pressable onPress={() => onChange("")} accessibilityRole="button" accessibilityLabel="مسح البحث"
        style={{ width: 44, height: 44, marginLeft: -10, alignItems: "center", justifyContent: "center" }}>
        <X size={18} color={theme.inkSoft} />
      </Pressable>}
    </View>
  );
}

/** One of her photos: the server signs its link, and nothing is drawn until it does (or if it no longer publishes it). */
export function useStorePhoto(path: string | null | undefined) {
  const [signed, setSigned] = useState<{ path: string; url?: string }>();
  useEffect(() => {
    if (!path) return;
    let alive = true;
    void photoUrl(path).then((url) => { if (alive) setSigned({ path, url }); });
    return () => { alive = false; };
  }, [path]);
  return path && signed?.path === path ? signed.url : undefined;
}

/** A picture that fades in once it has loaded, over the surface colour (no flash of a broken frame on a slow line).
 * A product with no photo shows the flower, as the kit's tiles do, never an empty grey box. */
export function Picture({ uri, style, label }: { uri?: string; style: ViewStyle; label?: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [fade] = useState(() => new Animated.Value(0));
  return (
    <View style={[{ backgroundColor: theme.surfaceAlt, overflow: "hidden" }, style]}>
      {!uri && <View style={{ flex: 1, alignItems: "center", justifyContent: "center", opacity: 0.5 }} testID="picture-placeholder">
        <NatureCareFlower size={36} side={false} label="" />
      </View>}
      {!!uri && <Animated.View style={{ flex: 1, opacity: fade }}>
        <Image source={{ uri }} resizeMode="cover" accessibilityLabel={label} accessibilityIgnoresInvertColors
          style={{ width: "100%", height: "100%" }}
          onLoad={() => (reduced ? fade.setValue(1) : landRun(Animated.timing(fade, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: native }), () => fade.setValue(1), duration.feedback))} />
      </Animated.View>}
    </View>
  );
}

/** The line at the very top of a build that is not open to customers: says plainly that it is a preview and takes no
 *  orders. It is part of the page (not dismissible), so no screenshot of a preview can pass for the open store. */
export function PreviewBanner() {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  if (config.ordersOpen) return null;
  const words = config.env === "production" ? "المتجر غير مفتوح للزبائن بعد" : "معاينة للتجربة · الطلبات تجريبية ولا تُسلَّم";
  return (
    <View accessibilityRole="text" testID="preview-banner" style={{ paddingTop: insets.top, backgroundColor: theme.goldSoft, borderBottomWidth: 1, borderBottomColor: theme.line }}>
      <T size={12} bold center color={theme.goldInk} style={{ paddingVertical: 6, paddingHorizontal: 12 }}>{words}</T>
    </View>
  );
}

/** The page's column: centred, at most PAGE_MAX wide, with the side margins. */
export function Column({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ width: "100%", maxWidth: PAGE_MAX, alignSelf: "center", paddingHorizontal: MARGIN }, style]}>{children}</View>;
}
