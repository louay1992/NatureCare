import { useAnimatedValue } from "./animation";
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Pressable,
  Text as NativeText,
  View,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
  useWindowDimensions,
  AccessibilityInfo,
  type TextProps,
  type ViewStyle,
  type StyleProp,
  type ScrollViewProps,
} from "react-native";
import { SvgXml } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { defaults, type Preferences } from "../domain/preferences";
import { palettes, type Palette } from "./palettes";
import paths from "./icon-paths.json";
export function RtlStrip(props: ScrollViewProps) {
  const ref = useRef<React.ElementRef<typeof ScrollView>>(null),
    placed = useRef(false),
    width = useRef(0);
  return (
    <ScrollView
      {...props}
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        if (width.current && next !== width.current)
          ref.current?.scrollToEnd({ animated: false });
        width.current = next;
        props.onLayout?.(event);
      }}
      onContentSizeChange={(w, h) => {
        if (w && !placed.current) {
          ref.current?.scrollToEnd({ animated: false });
          placed.current = true;
        }
        props.onContentSizeChange?.(w, h);
      }}
    />
  );
}
export const UiContext = createContext<{
  prefs: Preferences;
  motion: boolean;
  blurTarget: React.RefObject<React.ElementRef<typeof View> | null> | null;
}>({
  prefs: defaults,
  motion: true,
  blurTarget: null,
});
export function useTheme() {
  return themes[useContext(UiContext).prefs.theme];
}
export function useMotion() {
  return useContext(UiContext).motion;
}
export function useSystemReducedMotion() {
  const [system, setSystem] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setSystem);
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setSystem,
    );
    return () => subscription.remove();
  }, []);
  return system;
}
export function Text({ style, ...props }: TextProps) {
  const { prefs } = useContext(UiContext);
  const { s } = useTheme();
  const flat = StyleSheet.flatten(style),
    scale = prefs.font === "large" ? 1.15 : 1;
  const fontSize = (flat?.fontSize || 16) * scale;
  return (
    <NativeText
      {...props}
      style={[
        s.text,
        style,
        {
          fontSize,
          lineHeight:
            (flat?.lineHeight || Math.max(24, (flat?.fontSize || 16) * 1.4)) *
            scale,
        },
      ]}
    />
  );
}
export function Icon({
  name,
  size = 22,
  color,
}: {
  name: string;
  size?: number;
  color?: string;
}) {
  const { colors } = useTheme();
  const p = (paths as Record<string, string>)[name] || paths.box;
  return (
    <SvgXml
      xml={`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color || colors.primary}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`}
      width={size}
      height={size}
    />
  );
}
export function Button({
  label,
  onPress,
  icon,
  color,
  outline = false,
  accent = false,
  disabled = false,
  style,
  testID,
}: {
  label: string;
  onPress: () => void;
  icon?: string;
  color?: string;
  outline?: boolean;
  accent?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors, s } = useTheme();
  const fill =
    color ||
    (outline ? colors.primary : accent ? colors.accent : colors.action);
  const ink = outline ? fill : accent ? colors.onAccent : "#fff";
  const v = useAnimatedValue(1);
  const motion = useMotion();
  return (
    <Animated.View
      style={[{ minWidth: 0, flexShrink: 1, transform: [{ scale: v }] }, style]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        testID={testID}
        disabled={disabled}
        accessibilityState={{ disabled }}
        onPress={onPress}
        onPressIn={() => {
          if (motion)
            Animated.spring(v, {
              toValue: 0.96,
              useNativeDriver: Platform.OS !== "web",
            }).start();
        }}
        onPressOut={() =>
          Animated.spring(v, {
            toValue: 1,
            useNativeDriver: Platform.OS !== "web",
          }).start()
        }
        style={[
          s.button,
          {
            backgroundColor: outline ? colors.soft : fill,
            borderColor: outline ? colors.border : fill,
            borderWidth: outline ? 1 : 0,
          },
          disabled && { opacity: 0.45 },
        ]}
      >
        {icon && (
          <View style={{ flexShrink: 0 }}>
            <Icon name={icon} color={ink} size={20} />
          </View>
        )}
        <Text style={[s.buttonText, { color: ink }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}
export function StatusBadge({
  label,
  color,
  icon,
}: {
  label: string;
  color: string;
  icon?: string;
}) {
  const { colors, s } = useTheme();
  return (
    <View
      style={[
        s.row,
        {
          alignSelf: "flex-end",
          flexShrink: 1,
          backgroundColor: color + "14",
          borderRadius: 8,
          paddingHorizontal: 8,
          paddingVertical: 4,
          gap: 4,
        },
      ]}
    >
      {icon && <Icon name={icon} size={14} color={color} />}
      <Text
        style={{
          fontSize: 12,
          lineHeight: 18,
          fontWeight: "700",
          color: colors.text,
        }}
      >
        {label}
      </Text>
    </View>
  );
}
export function Card({
  children,
  style,
  testID,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { s } = useTheme();
  return <View testID={testID} style={[s.card, style]}>{children}</View>;
}
export function Hero({
  label,
  value,
  icon = "wallet",
  detail,
}: {
  label: string;
  value: string;
  icon?: string;
  detail?: string;
}) {
  const { colors, s } = useTheme();
  return (
    <LinearGradient
      colors={[colors.navy, colors.navy]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={s.hero}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
        <View style={s.row}>
          <Text style={{ color: colors.headerText, fontSize: 14, flex: 1 }}>
            {label}
          </Text>
          <Icon name={icon} color={colors.headerText} size={28} />
        </View>
        <Text
          testID="hero-value"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={{
            fontSize: value.length > 16 ? 22 : 30,
            fontWeight: "700",
            color: "#fff",
          }}
        >
          {value}
        </Text>
        {!!detail && (
          <Text style={{ color: colors.headerText, fontSize: 13 }}>
            {detail}
          </Text>
        )}
      </View>
    </LinearGradient>
  );
}
export function Empty({
  title = "لا توجد بيانات بعد",
  detail,
}: {
  title?: string;
  detail?: string;
}) {
  const { colors } = useTheme();
  return (
    <Card style={{ alignItems: "center", paddingVertical: 32, gap: 12 }}>
      <View
        style={{ backgroundColor: colors.soft, padding: 20, borderRadius: 48 }}
      >
        <Icon name="box" size={40} color={colors.muted} />
      </View>
      <Text style={{ fontWeight: "700" }}>{title}</Text>
      {detail && (
        <Text style={{ color: colors.muted, textAlign: "center" }}>
          {detail}
        </Text>
      )}
    </Card>
  );
}
export function Motion({
  children,
  identity,
  fill = true,
}: {
  children: React.ReactNode;
  identity: string;
  fill?: boolean;
}) {
  const a = useAnimatedValue(0);
  const motion = useMotion();
  useEffect(() => {
    a.setValue(motion ? 0 : 1);
    Animated.timing(a, {
      toValue: 1,
      duration: 280,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [identity, motion, a]);
  return (
    <Animated.View
      style={{
        flex: fill ? 1 : undefined,
        opacity: a,
        transform: [
          {
            translateY: a.interpolate({
              inputRange: [0, 1],
              outputRange: [identity === "more" ? 60 : 12, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}
export interface Anchor {
  x: number;
  y: number;
  width: number;
  height: number;
}
export function Sheet({
  title,
  children,
  onClose,
  closeDisabled = false,
  anchor,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  closeDisabled?: boolean;
  anchor?: Anchor;
}) {
  const { s } = useTheme();
  const { height, width } = useWindowDimensions(),
    insets = useSafeAreaInsets(),
    { blurTarget } = useContext(UiContext),
    a = useAnimatedValue(0);
  const [availableHeight, setAvailableHeight] = useState(height);
  const motion = useMotion();
  const panelWidth = Math.min(
    width - insets.left - insets.right - 24,
    anchor ? 480 : 760,
  );
  const top = anchor
    ? Math.min(
        Math.max(insets.top + 12, anchor.y + anchor.height + 8),
        Math.max(insets.top + 12, availableHeight - 240 - insets.bottom - 12),
      )
    : insets.top + 12;
  const panelHeight = Math.max(
    120,
    Math.min(
      anchor ? 640 : height * 0.88,
      availableHeight - top - insets.bottom - 12,
    ),
  );
  useEffect(() => {
    Animated.spring(a, {
      toValue: 1,
      damping: 25,
      stiffness: 210,
      mass: 0.8,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [a]);
  const close = () => {
    if (closeDisabled) return;
    Animated.timing(a, {
      toValue: 0,
      duration: motion ? 160 : 0,
      useNativeDriver: Platform.OS !== "web",
    }).start(onClose);
  };
  const left = anchor
    ? Math.min(
        width - insets.right - 12 - panelWidth,
        Math.max(
          insets.left + 12,
          anchor.x + anchor.width / 2 - panelWidth / 2,
        ),
      )
    : (width - panelWidth) / 2;
  const dx = anchor ? anchor.x + anchor.width / 2 - (left + panelWidth / 2) : 0;
  const dy = anchor ? anchor.y + anchor.height / 2 - top - panelHeight / 2 : 80;
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      accessibilityViewIsModal
      onAccessibilityEscape={close}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: motion ? a : 1 }]}
      >
        {(Platform.OS !== "android" || blurTarget) && (
          <BlurView
            blurTarget={blurTarget ?? undefined}
            blurMethod="dimezisBlurViewSdk31Plus"
            intensity={24}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        )}
        <Pressable
          onPress={close}
          disabled={closeDisabled}
          accessibilityLabel="إغلاق النافذة"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: "rgba(15,23,42,.22)" },
          ]}
        />
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        onLayout={(event) =>
          setAvailableHeight(event.nativeEvent.layout.height)
        }
        style={[
          StyleSheet.absoluteFill,
          {
            justifyContent: anchor ? "flex-start" : "flex-end",
            alignItems: anchor ? "flex-start" : "center",
            paddingTop: top,
            paddingHorizontal: 12,
            paddingBottom: insets.bottom + 12,
          },
        ]}
        pointerEvents="box-none"
      >
        <Animated.View
          testID="sheet-panel"
          style={[
            s.sheet,
            {
              flexShrink: 1,
              width: panelWidth,
              maxHeight: panelHeight,
              ...(anchor ? { height: panelHeight, marginLeft: left - 12 } : {}),
              opacity: motion ? a : 1,
              transform: [
                {
                  translateX: motion
                    ? a.interpolate({
                        inputRange: [0, 1],
                        outputRange: [dx, 0],
                      })
                    : 0,
                },
                {
                  translateY: motion
                    ? a.interpolate({
                        inputRange: [0, 1],
                        outputRange: [dy, 0],
                      })
                    : 0,
                },
                {
                  scale: motion
                    ? a.interpolate({
                        inputRange: [0, 1],
                        outputRange: [anchor ? 0.12 : 0.96, 1],
                      })
                    : 1,
                },
              ],
            },
          ]}
        >
          <View style={s.sheetHeading}>
            <Text style={{ fontWeight: "700", fontSize: 18, flex: 1 }}>
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إغلاق"
              accessibilityState={{ disabled: closeDisabled }}
              disabled={closeDisabled}
              onPress={close}
              style={s.iconButton}
            >
              <Icon name="x" />
            </Pressable>
          </View>
          <ScrollView
            style={{ flexGrow: 0, flexShrink: 1 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ padding: 16, paddingBottom: 30, gap: 12 }}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}
const createStyles = (colors: Palette) =>
  StyleSheet.create({
    text: {
      fontSize: 16,
      lineHeight: 24,
      color: colors.text,
      textAlign: "right",
      writingDirection: "rtl",
      flexShrink: 1,
      minWidth: 0,
    },
    row: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
    card: {
      backgroundColor: colors.card,
      borderRadius: 16,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
      shadowColor: colors.navy,
      shadowOpacity: 0.06,
      shadowOffset: { width: 0, height: 4 },
      shadowRadius: 12,
      elevation: 1,
    },
    button: {
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 12,
      borderRadius: 12,
      flexDirection: "row-reverse",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
    },
    buttonText: {
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "700",
      textAlign: "center",
      flexShrink: 1,
    },
    hero: {
      padding: 24,
      borderRadius: 24,
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 12,
    },
    input: {
      backgroundColor: colors.card,
      borderColor: colors.border,
      borderWidth: 1.5,
      borderRadius: 14,
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 16,
      textAlign: "right",
      color: colors.text,
    },
    muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    heading: { fontSize: 20, lineHeight: 28, fontWeight: "700" },
    pageTitle: { fontSize: 26, lineHeight: 36, fontWeight: "700" },
    sheet: {
      backgroundColor: colors.card,
      borderRadius: 24,
      overflow: "hidden",
      shadowColor: "#0f172a",
      shadowRadius: 25,
      shadowOpacity: 0.2,
      elevation: 20,
    },
    sheetHeading: {
      padding: 14,
      borderBottomWidth: 1,
      borderColor: colors.border,
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 10,
    },
    iconButton: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 13,
      backgroundColor: colors.soft,
    },
    chip: {
      minHeight: 44,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: colors.card,
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: 8,
    },
    content: { padding: 16, gap: 16, paddingBottom: 32 },
    notice: {
      borderRadius: 13,
      padding: 12,
      backgroundColor: colors.warningFill,
      borderWidth: 1,
      borderColor: colors.border,
    },
    hr: { height: 1, backgroundColor: colors.border, marginVertical: 8 },
  });

export const themes = {
  cedar: { colors: palettes.cedar, s: createStyles(palettes.cedar) },
  coast: { colors: palettes.coast, s: createStyles(palettes.coast) },
  night: { colors: palettes.night, s: createStyles(palettes.night) },
};
