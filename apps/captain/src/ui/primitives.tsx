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
import type { Preferences } from "../domain/preferences";
import paths from "./icon-paths.json";
export const colors = {
  primary: "#2563eb",
  navy: "#1e3a8a",
  bg: "#eef2f9",
  card: "#ffffff",
  border: "#e3e9f3",
  text: "#0f172a",
  muted: "#64748b",
  green: "#16a34a",
  red: "#ef4444",
};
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
  blurTarget: React.RefObject<React.ElementRef<typeof View> | null>;
}>({
  prefs: {
    basketCount: "kinds",
    cards: "compact",
    sort: "newest",
    motion: "full",
    font: "normal",
    haptics: true,
    home: "orders",
    hideBalance: false,
    basketSide: "left",
  },
  blurTarget: { current: null },
});
export function useMotion(preference?: Preferences["motion"]) {
  const { prefs } = useContext(UiContext);
  const [system, setSystem] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setSystem);
    const s = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setSystem,
    );
    return () => s.remove();
  }, []);
  return (preference || prefs.motion) === "full" && !system;
}
export function Text({ style, ...props }: TextProps) {
  const { prefs } = useContext(UiContext);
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
  color = colors.primary,
}: {
  name: string;
  size?: number;
  color?: string;
}) {
  const p = (paths as Record<string, string>)[name] || paths.box;
  return (
    <SvgXml
      xml={`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`}
      width={size}
      height={size}
    />
  );
}
export function Button({
  label,
  onPress,
  icon,
  color = colors.primary,
  outline = false,
  disabled = false,
  style,
  testID,
}: {
  label: string;
  onPress: () => void;
  icon?: string;
  color?: string;
  outline?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const v = useAnimatedValue(1);
  const motion = useMotion();
  return (
    <Animated.View style={[{ transform: [{ scale: v }] }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        testID={testID}
        disabled={disabled}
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
            backgroundColor: outline ? "#eef3ff" : color,
            borderColor: outline ? "#c7d7fb" : color,
            borderWidth: outline ? 1 : 0,
          },
          disabled && { opacity: 0.45 },
        ]}
      >
        {icon && (
          <Icon name={icon} color={outline ? color : "#fff"} size={20} />
        )}
        <Text style={[s.buttonText, { color: outline ? color : "#fff" }]}>
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}
export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[s.card, style]}>{children}</View>;
}
export function Hero({
  label,
  value,
  icon = "wallet",
}: {
  label: string;
  value: string;
  icon?: string;
}) {
  return (
    <LinearGradient
      colors={[colors.navy, colors.primary, "#3b82f6"]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={s.hero}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: "#dbeafe", fontSize: 14 }}>{label}</Text>
        <Text
          style={{
            fontSize: 31,
            fontWeight: "800",
            color: "#fff",
            marginTop: 8,
          }}
        >
          {value}
        </Text>
      </View>
      <Icon name={icon} color="#bfdbfe" size={42} />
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
  return (
    <Card style={{ alignItems: "center", paddingVertical: 28, gap: 10 }}>
      <View
        style={{ backgroundColor: "#eef3ff", padding: 20, borderRadius: 48 }}
      >
        <Icon name="box" size={40} color="#93b4f8" />
      </View>
      <Text style={{ fontWeight: "800" }}>{title}</Text>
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
  anchor,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  anchor?: Anchor;
}) {
  const { height, width } = useWindowDimensions(),
    { blurTarget } = useContext(UiContext),
    a = useAnimatedValue(0);
  const motion = useMotion();
  const panelWidth = Math.min(width - 24, anchor ? 480 : 760),
    panelHeight = Math.min(
      anchor ? 690 : height * 0.87,
      height - (anchor ? anchor.y + anchor.height + 28 : 24),
    );
  const top = anchor ? Math.max(12, anchor.y + anchor.height + 8) : undefined;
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
    Animated.timing(a, {
      toValue: 0,
      duration: motion ? 160 : 0,
      useNativeDriver: Platform.OS !== "web",
    }).start(onClose);
  };
  const dx = anchor ? anchor.x + anchor.width / 2 - width / 2 : 0,
    dy = anchor
      ? anchor.y + anchor.height / 2 - (top || 0) - panelHeight / 2
      : 80;
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      accessibilityViewIsModal
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: motion ? a : 1 }]}
      >
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={24}
          tint="dark"
          style={StyleSheet.absoluteFill}
        />
        <Pressable
          onPress={close}
          accessibilityLabel="إغلاق النافذة"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: "rgba(15,23,42,.22)" },
          ]}
        />
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[
          StyleSheet.absoluteFill,
          {
            justifyContent: anchor ? "flex-start" : "flex-end",
            alignItems: "center",
            paddingTop: top,
            paddingHorizontal: 12,
          },
        ]}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[
            s.sheet,
            {
              width: panelWidth,
              maxHeight: panelHeight,
              ...(anchor ? { height: panelHeight } : {}),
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
            <Text style={{ fontWeight: "800", fontSize: 18, flex: 1 }}>
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إغلاق"
              onPress={close}
              style={s.iconButton}
            >
              <Icon name="x" />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, paddingBottom: 30, gap: 12 }}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}
export const s = StyleSheet.create({
  text: {
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
    textAlign: "right",
    writingDirection: "rtl",
  },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: "#1e3a8a",
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 1,
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  buttonText: { fontSize: 15, fontWeight: "800", textAlign: "center" },
  hero: {
    padding: 22,
    borderRadius: 22,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 12,
  },
  input: {
    backgroundColor: "#f8fafd",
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
  muted: { color: colors.muted, fontSize: 13 },
  heading: { fontSize: 20, fontWeight: "800" },
  sheet: {
    backgroundColor: "#fff",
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
    backgroundColor: "#eef3ff",
  },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 24,
    backgroundColor: "#fff",
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
  },
  content: { padding: 14, gap: 14, paddingBottom: 28 },
  notice: {
    borderRadius: 13,
    padding: 12,
    backgroundColor: "#fff7e0",
    borderWidth: 1,
    borderColor: "#fde4b3",
  },
  hr: { height: 1, backgroundColor: colors.border, marginVertical: 8 },
});
