// Loading placeholders shaped like the content that is coming (cards, rows, amounts), with a soft light sweep moving
// right to left (the reading direction of Arabic). Reduced motion shows the same shapes without the sweep. Use the
// presets for lists and cards so every screen waits the same way instead of showing a bare spinner.
//
// One clock drives every placeholder on screen (skeletonClock.ts): the sweeps move together, as one surface catching the
// light, and the loop runs only while a placeholder is mounted, visible (SkeletonActive: a hidden tab pauses its own)
// and the app is in the foreground. The highlight follows the theme: a pale sheen on the light themes, a faint one on
// the dark (skeletonSheen). A region (SkeletonRegion) tells a screen reader once that the part is loading.
import React, { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { isLight } from "./color";
import { useReduceMotion, useUITheme } from "./theme";
import { retainSkeletonClock, skeletonClock, skeletonSheen, shouldAnnounce } from "./skeletonClock";

/** False while the placeholders are on a screen she cannot see (a hidden tab): their sweep stops, their shapes stay. */
export const SkeletonActive = createContext(true);

export function SkeletonBlock({ width = "100%", height = 14, radius, style }: { width?: DimensionValue; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const active = useContext(SkeletonActive);
  const [w, setW] = useState(0);
  const moving = !reduced && active && w > 0;
  useEffect(() => (moving ? retainSkeletonClock() : undefined), [moving]);
  const band = Math.min(w * 0.6, 160);
  // On a light surface the alternate surface is too close to tell apart; the line colour reads as a placeholder without
  // looking like a filled control. Dark surfaces already set the alternate surface apart.
  const light = isLight(theme.surface);
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ width, height, borderRadius: radius ?? Math.min(theme.radius.sm, height / 2), backgroundColor: light ? theme.line : theme.surfaceAlt, overflow: "hidden" }, style]}>
      {moving && (
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, width: band,
          transform: [{ translateX: skeletonClock.interpolate({ inputRange: [0, 1], outputRange: [w, -band] }) }] }}>
          <LinearGradient colors={skeletonSheen(light)} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1 }} />
        </Animated.View>
      )}
    </View>
  );
}

/** A part of a screen waiting for its data: one entry for a screen reader («جارٍ تحميل الطلبات»), said once when the
 *  part starts waiting; the placeholders inside are hidden from it. `active` pauses the sweep (an inner region inherits
 *  its screen's). */
export function SkeletonRegion({ label, announce = true, active, children, style, testID }: {
  label: string; announce?: boolean; active?: boolean; children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const inherited = useContext(SkeletonActive);
  const on = (active ?? true) && inherited;
  useEffect(() => {
    if (announce && on && shouldAnnounce(label, Date.now())) AccessibilityInfo.announceForAccessibility(label);
    // Once per wait: a region that stays mounted is not announced again when its screen comes back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <SkeletonActive.Provider value={on}>
      {/* The children sit directly in the region so its layout (rows, wraps, gaps) reaches them. They are not read one by
          one: an accessible view is one element on Android and iOS, and a progressbar's children are presentational. */}
      <View testID={testID} style={style} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}>
        {children}
      </View>
    </SkeletonActive.Provider>
  );
}

/** A card placeholder: title line, two detail lines and an amount, matching the apps' order and ledger cards. */
export function SkeletonCard({ lines = 2, amount = true }: { lines?: number; amount?: boolean }) {
  const theme = useUITheme();
  const pad = theme.density === "compact" ? 12 : 16;
  return (
    <View accessible accessibilityLabel="جارٍ التحميل" style={{ backgroundColor: theme.surface, borderRadius: theme.radius.md, borderCurve: "continuous", borderWidth: 1, borderColor: theme.frame ?? theme.line, padding: pad, gap: 10 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12 }}>
        <SkeletonBlock width={40} height={40} radius={theme.radius.sm} />
        <View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}>
          <SkeletonBlock width="62%" height={14} />
          <SkeletonBlock width="38%" height={12} />
        </View>
        {amount && <SkeletonBlock width={72} height={18} />}
      </View>
      {Array.from({ length: Math.max(0, lines - 1) }, (_, i) => <SkeletonBlock key={i} width={i % 2 ? "70%" : "88%"} height={12} style={{ alignSelf: "flex-end" }} />)}
    </View>
  );
}

/** A list of card placeholders; staggered so the list seems to arrive rather than flash. */
export function SkeletonList({ count = 4, lines = 2, amount = true }: { count?: number; lines?: number; amount?: boolean }) {
  return <View style={{ gap: 12 }}>{Array.from({ length: count }, (_, i) => <SkeletonCard key={i} lines={lines} amount={amount} />)}</View>;
}
