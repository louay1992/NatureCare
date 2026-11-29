import React, { Fragment, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ClipboardList, House, Plus, ShoppingBasket, UserRound, type LucideIcon } from "lucide-react-native";
import Animated, { interpolate, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import * as Haptics from "expo-haptics";
import { Txt } from "../../design/kit";
import { timing } from "../../design/motion";
import { font, radius, shadow, space, touch } from "../../design/tokens";
import { usePalette, useThemeName, themedStyles } from "../../design/Theme";
import { accentInk } from "../../design/palettes";
import { MotionIcon } from "../../design/MotionIcon";

export const tabLabels = {
  home: "الرئيسية",
  products: "المنتجات",
  orders: "طلباتي",
  account: "حسابي",
} as const;

export type Tab = keyof typeof tabLabels;
const tabs: { key: Tab; Icon: LucideIcon }[] = [
  { key: "home", Icon: House },
  { key: "products", Icon: ShoppingBasket },
  { key: "orders", Icon: ClipboardList },
  { key: "account", Icon: UserRound },
];

const trayTop = 17;
const actionWidth = 74;
const actionSize = 53;
const markerWidth = 44;
const markerHeight = 29;

function trayOutline(width: number, height: number) {
  const center = width / 2;
  const corner = 22;
  return [
    `M ${corner} ${trayTop} H ${center - 46}`,
    `C ${center - 31} ${trayTop} ${center - 34} 33 ${center - 26} 45`,
    `C ${center - 14} 62 ${center + 14} 62 ${center + 26} 45`,
    `C ${center + 34} 33 ${center + 31} ${trayTop} ${center + 46} ${trayTop}`,
    `H ${width - corner} Q ${width} ${trayTop} ${width} ${trayTop + corner}`,
    `V ${height - corner} Q ${width} ${height} ${width - corner} ${height}`,
    `H ${corner} Q 0 ${height} 0 ${height - corner}`,
    `V ${trayTop + corner} Q 0 ${trayTop} ${corner} ${trayTop} Z`,
  ].join(" ");
}

function NavTab({ Icon, label, active, disabled, attention, onPress }: {
  Icon: LucideIcon;
  label: string;
  active: boolean;
  disabled: boolean;
  attention: boolean;
  onPress: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const lift = useSharedValue(active ? 1 : 0);
  useEffect(() => { lift.set(timing(active ? 1 : 0, 240)); }, [active, lift]);
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -lift.get() * 1.5 }, { scale: 1 + lift.get() * 0.06 }],
  }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityHint={attention ? "توجد طلبات تحتاج متابعة" : undefined}
      accessibilityState={{ selected: active, disabled }}
      aria-selected={active}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
    >
      {({ pressed }) => <>
        <Animated.View style={[styles.iconFrame, iconStyle]}>
          <MotionIcon icon={Icon} pressed={pressed} selected={active} size={21} color={active ? color.brandDeep : color.brandSoft} strokeWidth={active ? 2.25 : 1.75} />
          {attention && <View style={styles.dot} />}
        </Animated.View>
        <Txt kind="caption" tone="onBrand" maxFontSizeMultiplier={1.45} style={[styles.label, active && styles.activeLabel]}>{label}</Txt>
      </>}
    </Pressable>
  );
}

export function BottomNav({ selected, disabled, orderDisabled, attention, select, newOrder }: {
  selected: Tab | null;
  disabled: boolean;
  orderDisabled: boolean;
  attention: boolean;
  select: (tab: Tab) => void;
  newOrder: () => void;
}) {
  const color = usePalette();
  const inkOnAccent = accentInk(useThemeName());
  const styles = useStyles();
  const [layout, setLayout] = useState({ width: 0, height: 0 });
  const current = tabs.findIndex((tab) => tab.key === selected);
  const cursor = useSharedValue(current >= 0 ? 3 - current : 3);
  const visibility = useSharedValue(current >= 0 ? 1 : 0);
  const press = useSharedValue(0);
  useEffect(() => {
    if (current >= 0) cursor.set(timing(3 - current, 330));
    visibility.set(timing(current >= 0 ? 1 : 0, 180));
  }, [current, cursor, visibility]);

  const cell = Math.max(0, (layout.width - actionWidth) / 4);
  const marker = useAnimatedStyle(() => {
    const position = cursor.get();
    const center = interpolate(position, [0, 1, 2, 3], [cell * 0.5, cell * 1.5, cell * 2.5 + actionWidth, cell * 3.5 + actionWidth]);
    const cross = interpolate(position, [0, 1, 1.26, 1.74, 2, 3], [1, 1, 0, 0, 1, 1]);
    return { opacity: cross * visibility.get(), transform: [{ translateX: center - markerWidth / 2 }, { scaleX: 0.8 + cross * 0.2 }] };
  });
  const actionMotion = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - press.get() * 0.09 }, { rotate: `${press.get() * 10}deg` }],
  }));

  return (
    <View style={styles.container}>
      <View style={styles.dock} onLayout={({ nativeEvent }) => {
        const { width, height } = nativeEvent.layout;
        setLayout((value) => value.width === width && value.height === height ? value : { width, height });
      }}>
        {layout.width > 0 && layout.height > 0 && (
          <>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width={layout.width} height={layout.height}>
                <Path d={trayOutline(layout.width, layout.height)} fill={color.brandDeep} />
              </Svg>
            </View>
            <Animated.View pointerEvents="none" style={[styles.marker, marker]} />
          </>
        )}
        <View accessibilityRole="tablist" style={styles.tabRow}>
          {tabs.map(({ key, Icon }, index) => (
            <Fragment key={key}>
              {index === 2 && <View style={styles.gap} />}
              <NavTab Icon={Icon} label={tabLabels[key]} active={key === selected} disabled={disabled}
                attention={key === "orders" && attention} onPress={() => select(key)} />
            </Fragment>
          ))}
        </View>
        <View pointerEvents="box-none" style={styles.actionSlot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إنشاء طلب جديد"
            accessibilityState={{ disabled: orderDisabled }}
            disabled={orderDisabled}
            onPressIn={() => press.set(timing(1, 100))}
            onPressOut={() => press.set(timing(0, 210))}
            onPress={() => { void Haptics.selectionAsync().catch(() => {}); newOrder(); }}
            style={[styles.action, orderDisabled && styles.pressed]}
          >
            <Animated.View style={[styles.actionCircle, actionMotion]}>
              <Plus size={28} strokeWidth={2.35} color={inkOnAccent} />
            </Animated.View>
            <Txt kind="caption" tone="onBrand" maxFontSizeMultiplier={1.45} style={styles.actionLabel}>طلب جديد</Txt>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  container: { alignItems: "center", paddingHorizontal: space.md, paddingBottom: space.sm },
  dock: { width: "100%", maxWidth: 620, direction: "ltr" },
  tabRow: { flexDirection: "row-reverse", paddingTop: trayTop + 5 },
  gap: { width: actionWidth },
  tab: { flex: 1, minWidth: 0, minHeight: touch + 11, alignItems: "center", paddingBottom: space.sm, gap: 1 },
  pressed: { opacity: 0.6 },
  marker: { position: "absolute", top: trayTop + 5, left: 0, width: markerWidth, height: markerHeight, borderRadius: radius.pill, backgroundColor: color.brandSoft },
  iconFrame: { width: markerWidth, height: markerHeight, alignItems: "center", justifyContent: "center" },
  label: { textAlign: "center", color: color.brandSoft },
  activeLabel: { fontFamily: font.bold, color: color.onBrand },
  dot: { position: "absolute", top: 2, right: 7, width: 7, height: 7, borderRadius: 4, backgroundColor: color.gold },
  actionSlot: { position: "absolute", top: 0, bottom: 0, left: "50%", width: actionWidth, marginLeft: -actionWidth / 2 },
  action: { alignItems: "center", minHeight: touch, gap: 6 },
  actionCircle: { ...shadow.card, width: actionSize, height: actionSize, borderRadius: actionSize / 2, alignItems: "center", justifyContent: "center", backgroundColor: color.gold, borderWidth: 1, borderColor: color.goldSoft },
  actionLabel: { textAlign: "center", fontFamily: font.bold },
}));
