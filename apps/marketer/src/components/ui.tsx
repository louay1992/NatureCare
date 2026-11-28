import {
  palette,
  defaults,
  textScale,
  shapeRadius,
  type Palette,
  type Preferences,
} from "../theme/preferences";
import { useAppearance } from "../theme/AppearanceProvider";
import React from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  KeyboardAvoidingView,
  Platform,
  Image,
  Modal,
  Animated,
  Easing,
  useWindowDimensions,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { useRouter, usePathname } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useReducedMotion } from "./motion";
import Svg, { Path } from "react-native-svg";
import { useStore } from "../state/store";
import type { Product } from "../domain/orders";
import { covers } from "../data/media";
export const C = palette(defaults);
export function T({
  children,
  style,
  bold = false,
  ...props
}: React.ComponentProps<typeof Text> & { bold?: boolean }) {
  const { colors: C } = useAppearance();

  const { preferences: prefs } = useAppearance();
  const flat = StyleSheet.flatten(style) || {};
  const scale = textScale(prefs);
  return (
    <Text
      {...props}
      style={[
        {
          fontFamily: bold ? "ArabicBold" : "Arabic",
          fontSize: 15,
          lineHeight: 27,
          color: C.text,
          textAlign: "right",
        },
        style,
        {
          fontSize: (flat.fontSize || 15) * scale,
          lineHeight: (flat.lineHeight || 27) * scale,
        },
      ]}
    >
      {children}
    </Text>
  );
}
const paths: Record<string, string> = {
  menu: "M4 6h16M8 12h12M4 18h16",
  heart: "M12 21 3 12a5 5 0 0 1 9-5 5 5 0 0 1 9 5Z",
  target: "M21 12a9 9 0 1 1-9-9m8-1-8 10m0-5a5 5 0 1 0 5 5m-5-1 1 1m5-10v5h5",
  invest: "M4 19V9m5 10V5m6 14v-7m5 7V3M2 22h20",
  palette:
    "M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 1-4 2 2 0 0 1 1-4h2a4 4 0 0 0 3-5 9 9 0 0 0-9-5ZM7 8h.1M12 6h.1M17 8h.1M6 13h.1",
  moon: "M20 14A9 9 0 0 1 10 3a9 9 0 1 0 10 11Z",
  chevron: "m8 4 8 8-8 8",

  play: "m8 4 13 8-13 8V4Z",
  rotate: "M20 7v-4m0 4h-4m4 0a9 9 0 1 0 1 8M8 12l3 3 5-6",
  filter: "M3 5h18M6 12h12M9 19h6",
  list: "M8 5h13M8 12h13M8 19h13M3 5h1M3 12h1M3 19h1",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1m-2 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0",
  drop: "M12 2C10 6 4 11 4 15a8 8 0 0 0 16 0c0-4-6-9-8-13Z",
  home: "M3 10 12 3l9 7v10h-6v-7H9v7H3Z",
  bag: "M5 7h14l1 14H4L5 7Zm3 0V5a4 4 0 0 1 8 0v2",
  orders: "M7 3h10v3h3v15H4V6h3V3Zm1 7h8M8 14h8M8 18h5",
  wallet: "M3 6h17v15H3V6Zm0 0V3h14v3m3 6h-6v5h6",
  grid: "M3 3h7v7H3Zm11 0h7v7h-7ZM3 14h7v7H3Zm11 0h7v7h-7Z",
  bell: "M6 9a6 6 0 0 1 12 0v7l2 2H4l2-2V9Zm4 12h4",
  search: "M20 20l-5-5m2-6a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  check: "m5 12 4 4L20 5",
  back: "m9 4 8 8-8 8",
  leaf: "M20 3C8 2 2 9 5 16s17 3 15-13ZM5 20 16 8",
  close: "m5 5 14 14M5 19 19 5",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-3a8 8 0 0 1 16 0v3",
  pin: "M19 9c0 6-7 12-7 12S5 15 5 9a7 7 0 0 1 14 0Zm-4 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  clock: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  star: "m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z",
  logout: "M9 3H3v18h6m5-15 6 6-6 6m-7-6h13",
  shield: "M12 2 3 6v7c0 5 9 9 9 9s9-4 9-9V6L12 2Zm-5 10 3 3 7-7",
};
export function Icon({
  name,
  size = 22,
  color,
  filled = false,
}: {
  name: string;
  size?: number;
  color?: string;
  filled?: boolean;
}) {
  const { colors: C } = useAppearance();
  color ??= C.green;

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d={paths[name] || paths.leaf}
        fill={filled ? color : "none"}
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
export function Button({
  label,
  onPress,
  secondary = false,
  disabled = false,
  testID,
  icon,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  testID?: string;
  icon?: string;
}) {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  const reduce = useReducedMotion();
  const [feedback] = React.useState(() => new Animated.Value(1));
  const [labelIn] = React.useState(() => new Animated.Value(1));
  React.useEffect(() => {
    labelIn.setValue(reduce ? 1 : 0);
    const animation = Animated.timing(labelIn, {
      toValue: 1,
      duration: reduce ? 0 : 180,
      useNativeDriver: Platform.OS !== "web",
    });
    animation.start();
    return () => animation.stop();
  }, [label, labelIn, reduce]);
  return (
    <Animated.View style={{ transform: [{ scale: feedback }] }}>
      <Pressable
        onPressIn={() =>
          Animated.spring(feedback, {
            toValue: reduce ? 1 : 0.975,
            useNativeDriver: Platform.OS !== "web",
            speed: 30,
            bounciness: 3,
          }).start()
        }
        onPressOut={() =>
          Animated.spring(feedback, {
            toValue: 1,
            useNativeDriver: Platform.OS !== "web",
            speed: 30,
            bounciness: 3,
          }).start()
        }
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          s.button,
          secondary && s.secondary,
          { opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        ]}
      >
        {!secondary && (
          <LinearGradient
            pointerEvents="none"
            colors={[C.primary, "#316e52", C.primary]}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={[StyleSheet.absoluteFill, { borderRadius: 16 }]}
          />
        )}
        <Animated.View
          style={{
            opacity: labelIn,
            flexDirection: "row-reverse",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          {icon && (
            <Icon name={icon} color={secondary ? C.green : C.onPrimary} />
          )}
          <T
            bold
            style={{
              color: secondary ? C.green : C.onPrimary,
              textAlign: "center",
            }}
          >
            {label}
          </T>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  return <View style={[s.card, style]}>{children}</View>;
}
export function Row({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  return <View style={[s.row, style]}>{children}</View>;
}
export function Section({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  const { colors: C } = useAppearance();

  return (
    <Row
      style={{
        justifyContent: "space-between",
        marginTop: 24,
        marginBottom: 12,
      }}
    >
      <T bold style={{ fontSize: 19 }}>
        {title}
      </T>
      {action &&
        (onPress ? (
          <Pressable
            accessibilityRole="button"
            onPress={onPress}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <T style={{ color: C.green, fontSize: 14 }}>{action}</T>
          </Pressable>
        ) : (
          <T style={{ color: C.muted, fontSize: 13 }}>{action}</T>
        ))}
    </Row>
  );
}
export function Tag({ label, color }: { label: string; color?: string }) {
  const { colors: C } = useAppearance();
  color ??= C.green;

  return (
    <View
      style={{
        backgroundColor: color + "12",
        borderRadius: 9,
        paddingHorizontal: 10,
        paddingVertical: 3,
        alignSelf: "flex-start",
        maxWidth: "100%",
      }}
    >
      <T style={{ fontSize: 12, color, lineHeight: 23 }}>{label}</T>
    </View>
  );
}
export function Field({
  label,
  error,
  ...props
}: TextInputProps & { label: string; error?: string }) {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  return (
    <View style={{ gap: 5, marginBottom: 14 }}>
      <T bold style={{ fontSize: 14 }}>
        {label}
      </T>
      <TextInput
        {...props}
        accessibilityLabel={label}
        placeholderTextColor="#96a39a"
        style={[s.input, props.style]}
      />
      {error && <T style={{ color: C.red, fontSize: 13 }}>{error}</T>}
    </View>
  );
}
export function Empty({
  title,
  body,
  action,
  onPress,
}: {
  title: string;
  body: string;
  action?: string;
  onPress?: () => void;
}) {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  return (
    <View style={{ alignItems: "center", paddingVertical: 56, gap: 12 }}>
      <View style={s.emptyIcon}>
        <Icon name="bag" size={32} />
      </View>
      <T bold style={{ fontSize: 20, textAlign: "center" }}>
        {title}
      </T>
      <T style={{ color: C.muted, textAlign: "center", maxWidth: 310 }}>
        {body}
      </T>
      {action && onPress && <Button label={action} onPress={onPress} />}
    </View>
  );
}
const tabs = [
  { path: "/", label: "الرئيسية", icon: "home" },
  { path: "/catalog", label: "المنتجات", icon: "bag" },
  { path: "/orders", label: "طلباتي", icon: "orders" },
  { path: "/earnings", label: "أرباحي", icon: "wallet" },
  { path: "/more", label: "المزيد", icon: "grid" },
];
export function Shell({
  children,
  title,
  back = false,
  footer,
  tabsVisible = true,
}: {
  children: React.ReactNode;
  title?: string;
  back?: boolean;
  footer?: React.ReactNode;
  tabsVisible?: boolean;
}) {
  const { colors: C, preferences } = useAppearance();
  const s = React.useMemo(() => stylesFor(C, preferences), [C, preferences]);

  const [drawer, setDrawer] = React.useState(false);
  const router = useRouter(),
    store = useStore();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.canvas }}>
      <View style={s.app}>
        <View style={s.demo}>
          <T
            style={{
              fontSize: 11,
              lineHeight: 21,
              color: C.gold,
              textAlign: "center",
            }}
          >
            نسخة تجريبية · بيانات توضيحية · لا تنشئ طلبات فعلية
          </T>
        </View>
        <Row style={s.header}>
          {back ? (
            <Pressable
              accessibilityLabel="رجوع"
              accessibilityRole="button"
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace("/")
              }
              style={s.iconButton}
            >
              <Icon name="back" />
            </Pressable>
          ) : (
            <Row style={{ gap: 8 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="فتح القائمة"
                onPress={() => setDrawer(true)}
                style={s.iconButton}
              >
                <Icon name="menu" />
              </Pressable>
              <T bold style={{ fontSize: 18, color: C.green }}>
                NatureCare
              </T>
            </Row>
          )}
          <T
            bold
            numberOfLines={2}
            style={{ fontSize: 18, flex: 1, textAlign: "center", minWidth: 0 }}
          >
            {title}
          </T>
          <Row style={{ gap: 8 }}>
            {!back && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="الإشعارات"
                onPress={() => router.push("/notifications")}
                style={s.iconButton}
              >
                <Icon name="bell" />
                {!store.readNotifications && <View style={s.dot} />}
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="السلة"
              onPress={() => router.push("/cart")}
              style={s.iconButton}
            >
              <Icon name="bag" />
              {store.cart.length > 0 && (
                <View style={s.count}>
                  <T style={{ color: "white", fontSize: 10, lineHeight: 16 }}>
                    {store.cart.length}
                  </T>
                </View>
              )}
            </Pressable>
          </Row>
        </Row>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 20, paddingBottom: 30 }}
          >
            {store.error && (
              <Pressable onPress={store.clearError}>
                <T
                  style={{ backgroundColor: C.pink, padding: 12, color: C.red }}
                >
                  {store.error}
                </T>
              </Pressable>
            )}
            {children}
          </ScrollView>
          {footer && <View style={s.footer}>{footer}</View>}
        </KeyboardAvoidingView>
        {tabsVisible && <BottomNavigation />}
        <NavigationDrawer visible={drawer} onClose={() => setDrawer(false)} />
      </View>
    </SafeAreaView>
  );
}
export function ProductArt({
  product,
  large = false,
}: {
  product: Product;
  large?: boolean;
}) {
  const { preferences } = useAppearance();

  return (
    <Image
      accessibilityLabel={product.name}
      source={covers[product.id]}
      resizeMode="contain"
      style={{
        width: "100%",
        height: large ? 290 : 180,
        borderRadius: shapeRadius(preferences),
        backgroundColor: product.tone + "0b",
      }}
    />
  );
}
const stylesFor = (C: Palette, preferences: Preferences) =>
  StyleSheet.create({
    app: {
      flex: 1,
      width: "100%",
      maxWidth: 520,
      alignSelf: "center",
      backgroundColor: C.bg,
    },
    row: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
    demo: { backgroundColor: C.mint, paddingVertical: 3 },
    header: {
      paddingHorizontal: 20,
      paddingVertical: 14,
      justifyContent: "space-between",
      backgroundColor: C.white,
      borderBottomWidth: 1,
      borderColor: C.line,
    },
    iconButton: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: C.bg,
      alignItems: "center",
      justifyContent: "center",
    },
    dot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: C.gold,
      position: "absolute",
      top: 8,
      right: 9,
    },
    count: {
      position: "absolute",
      top: 0,
      right: 0,
      borderRadius: 10,
      minWidth: 17,
      alignItems: "center",
      backgroundColor: C.primary,
    },
    button: {
      backgroundColor: C.primary,
      borderRadius: 16,
      paddingHorizontal: 20,
      paddingVertical: 12,
      minHeight: 52,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row-reverse",
      gap: 8,
    },
    secondary: { backgroundColor: C.mint },
    card: {
      backgroundColor: C.white,
      borderRadius: shapeRadius(preferences),
      padding: 17,
      borderWidth: 1,
      borderColor: C.line,
      gap: 8,
    },
    input: {
      backgroundColor: C.white,
      borderWidth: 1,
      borderColor: C.line,
      borderRadius: 14,
      paddingHorizontal: 15,
      paddingVertical: 12,
      minHeight: 52,
      fontFamily: "Arabic",
      fontSize: 15,
      textAlign: "right",
      color: C.text,
    },
    footer: {
      padding: 16,
      borderTopWidth: 1,
      borderColor: C.line,
      backgroundColor: C.white,
    },
    nav: {
      flexDirection: "row-reverse",
      paddingHorizontal: 10,
      paddingVertical: 9,
      gap: 3,
      borderTopWidth: 1,
      borderColor: C.line,
      backgroundColor: C.white,
    },
    tab: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 2,
      paddingVertical: 6,
      borderRadius: 16,
    },
    emptyIcon: {
      width: 72,
      height: 72,
      borderRadius: shapeRadius(preferences),
      backgroundColor: C.mint,
      alignItems: "center",
      justifyContent: "center",
    },
  });

function BottomNavigation() {
  const { colors: C, preferences } = useAppearance(),
    router = useRouter(),
    path = usePathname(),
    reduce = useReducedMotion();
  const [width, setWidth] = React.useState(0),
    [position] = React.useState(() => new Animated.Value(0));
  const index =
    path === "/"
      ? 0
      : path.startsWith("/catalog") ||
          path.startsWith("/categories") ||
          path.startsWith("/product")
        ? 1
        : path.startsWith("/orders") || path.startsWith("/order")
          ? 2
          : path.startsWith("/earnings")
            ? 3
            : 4;
  const cell = Math.max(0, (width - 20) / 5);
  React.useEffect(() => {
    const a = Animated.spring(position, {
      toValue: (4 - index) * cell,
      useNativeDriver: Platform.OS !== "web",
      speed: 24,
      bounciness: 3,
    });
    if (reduce) position.setValue((4 - index) * cell);
    else a.start();
    return () => a.stop();
  }, [cell, index, position, reduce]);
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{
        backgroundColor: C.white,
        paddingHorizontal: 10,
        paddingVertical: 9,
        borderTopWidth: 1,
        borderColor: C.line,
      }}
    >
      <View style={{ flexDirection: "row-reverse", minHeight: 62 }}>
        {width > 0 && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: cell,
              backgroundColor: C.mint,
              borderRadius: shapeRadius(preferences) - 4,
              transform: [{ translateX: position }],
            }}
          />
        )}
        {tabs.map((tab, i) => (
          <Pressable
            key={tab.path}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: index === i }}
            aria-selected={index === i}
            onPress={() => router.replace(tab.path as "/")}
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              paddingVertical: 5,
              gap: 3,
            }}
          >
            <Icon name={tab.icon} color={index === i ? C.green : C.muted} />
            <T
              bold={index === i}
              numberOfLines={1}
              style={{
                fontSize: 11,
                lineHeight: 22,
                color: index === i ? C.green : C.muted,
              }}
            >
              {tab.label}
            </T>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
const navigation = [
  { path: "/", label: "الرئيسية", icon: "home" },
  { path: "/catalog", label: "المنتجات", icon: "bag" },
  { path: "/orders", label: "طلباتي", icon: "orders" },
  { path: "/earnings", label: "أرباحي", icon: "wallet" },
  { path: "/goals", label: "الأهداف", icon: "target" },
  { path: "/points", label: "النقاط", icon: "star" },
  { path: "/investments", label: "الاستثمار", icon: "invest" },
];
function NavigationDrawer({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { colors: C } = useAppearance(),
    router = useRouter(),
    path = usePathname(),
    store = useStore(),
    reduce = useReducedMotion(),
    { width } = useWindowDimensions();
  const [collapsed, setCollapsed] = React.useState(false),
    [productsOpen, setProductsOpen] = React.useState(false),
    [rail] = React.useState(() => new Animated.Value(294));
  React.useEffect(() => {
    const a = Animated.timing(rail, {
      toValue: collapsed ? 80 : Math.min(294, width - 28),
      duration: reduce ? 0 : 230,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    a.start();
    return () => a.stop();
  }, [collapsed, rail, reduce, width]);
  const go = (destination: string) => {
    onClose();
    router.push(destination as "/");
  };
  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduce ? "none" : "fade"}
      onRequestClose={onClose}
    >
      <View
        style={{ flex: 1, backgroundColor: "#08180f66", alignItems: "center" }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق القائمة"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View
          pointerEvents="box-none"
          style={{
            width: "100%",
            maxWidth: 520,
            height: "100%",
            alignItems: "flex-end",
            paddingTop: 12,
            paddingBottom: 12,
          }}
        >
          <Animated.View
            accessibilityViewIsModal
            style={{
              width: rail,
              flex: 1,
              borderTopLeftRadius: 44,
              borderBottomLeftRadius: 44,
              overflow: "hidden",
              borderWidth: 1,
              borderColor: C.line,
              backgroundColor: C.glass,
            }}
          >
            <BlurView
              intensity={32}
              tint={C.darkMode ? "dark" : "light"}
              style={{ flex: 1, padding: collapsed ? 12 : 18 }}
            >
              <Row
                style={{ justifyContent: "space-between", marginBottom: 20 }}
              >
                {!collapsed && (
                  <T bold style={{ fontSize: 20, color: C.green }}>
                    NatureCare
                  </T>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    collapsed ? "توسيع القائمة" : "طي القائمة"
                  }
                  onPress={() => setCollapsed(!collapsed)}
                  style={{
                    width: 44,
                    height: 44,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: C.mint,
                    borderRadius: 16,
                  }}
                >
                  <Icon name="menu" />
                </Pressable>
              </Row>
              {!collapsed && (
                <View
                  style={{
                    padding: 14,
                    backgroundColor: C.mint,
                    borderRadius: 22,
                    marginBottom: 16,
                  }}
                >
                  <Row>
                    <Icon name="user" size={25} />
                    <View>
                      <T bold>مسوّقة NatureCare</T>
                      <T style={{ fontSize: 11, color: C.muted }}>
                        حساب المعاينة
                      </T>
                    </View>
                  </Row>
                </View>
              )}
              <ScrollView showsVerticalScrollIndicator={false}>
                {navigation.map((item) => (
                  <View key={item.path}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={item.label}
                      accessibilityState={{ selected: path === item.path }}
                      aria-selected={path === item.path}
                      onPress={() => go(item.path)}
                      style={{
                        flexDirection: "row-reverse",
                        alignItems: "center",
                        minHeight: 51,
                        paddingHorizontal: 12,
                        borderRadius: 18,
                        backgroundColor:
                          path === item.path ? C.mint : "transparent",
                        gap: 12,
                        marginBottom: 5,
                      }}
                    >
                      <Icon
                        name={item.icon}
                        color={path === item.path ? C.green : C.muted}
                      />
                      {!collapsed && (
                        <T
                          bold={path === item.path}
                          style={{
                            flex: 1,
                            color: path === item.path ? C.green : C.text,
                          }}
                        >
                          {item.label}
                        </T>
                      )}
                    </Pressable>
                    {item.path === "/catalog" && !collapsed && (
                      <>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="خيارات تصفح المنتجات"
                          accessibilityState={{ expanded: productsOpen }}
                          aria-expanded={productsOpen}
                          onPress={() => setProductsOpen(!productsOpen)}
                          style={{
                            paddingRight: 46,
                            minHeight: 38,
                            justifyContent: "center",
                          }}
                        >
                          <T style={{ fontSize: 12, color: C.muted }}>
                            {productsOpen
                              ? "إخفاء خيارات التصفح"
                              : "الأصناف والمفضلة"}
                          </T>
                        </Pressable>
                        {productsOpen && (
                          <View style={{ paddingRight: 46 }}>
                            {[
                              { path: "/categories", label: "كل الأصناف" },
                              {
                                path: "/catalog?favorites=1",
                                label: "منتجاتي المفضلة",
                              },
                            ].map((x) => (
                              <Pressable
                                key={x.path}
                                accessibilityRole="button"
                                accessibilityLabel={x.label}
                                onPress={() => go(x.path)}
                                style={{
                                  minHeight: 42,
                                  justifyContent: "center",
                                }}
                              >
                                <T style={{ fontSize: 13 }}>{x.label}</T>
                              </Pressable>
                            ))}
                          </View>
                        )}
                      </>
                    )}
                  </View>
                ))}
              </ScrollView>
              <View
                style={{
                  paddingTop: 12,
                  borderTopWidth: 1,
                  borderColor: C.line,
                }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="المظهر والتفضيلات"
                  onPress={() => go("/appearance")}
                  style={{
                    flexDirection: "row-reverse",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 48,
                    paddingHorizontal: 12,
                  }}
                >
                  <Icon name="palette" />
                  {!collapsed && <T>المظهر والتفضيلات</T>}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="الخروج من التجربة"
                  onPress={() => {
                    onClose();
                    store.leave();
                    router.replace("/");
                  }}
                  style={{
                    flexDirection: "row-reverse",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 48,
                    paddingHorizontal: 12,
                  }}
                >
                  <Icon name="logout" color={C.muted} />
                  {!collapsed && (
                    <T style={{ color: C.muted }}>الخروج من التجربة</T>
                  )}
                </Pressable>
              </View>
            </BlurView>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}
