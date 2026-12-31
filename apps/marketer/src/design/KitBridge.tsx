// Maps the marketer's active theme and corner style onto the shared NatureCare kit, and mounts the shared toasts once
// for the whole app. The system "remove animations" setting is applied inside the kit.
//
// The toasts' top: the app's root SafeAreaView pads only the left, right and bottom edges and leaves the top to the
// painted status-bar band (App's TopInset), so the layer the toast stack is drawn in starts at the very top of the
// screen. With Android edge-to-edge (SDK 58) the status bar is drawn over the app, and in an installed PWA the page
// runs under the notch, so the stack must add the status bar's height itself or it sits under the clock and the
// battery (owner's report, 7 December 2026). App renders <KitBridge> bare inside its SafeAreaProvider (App cannot read
// the insets itself because it creates that provider), so the inset is read here; a caller may still pass its own.
// The captain app passes `insets.top` the same way, and the toast layers inside Modals reuse this inset (Toast.tsx).
import React, { useMemo, type ReactNode } from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NatureCareUIProvider, ToastProvider, type UITheme } from "@naturecare/ui";
import { accentInk, isDark } from "./palettes";
import { useCorners, usePalette, useTextScale, useThemeName } from "./Theme";
import { font } from "./tokens";
import { useSalesMotion } from "./interaction/useSalesMotion";
import { useReducedMotionSetting } from "./motion";

const family = (name: string) => (Platform.OS === "web" ? `${name}, Roboto, "Segoe UI", "Noto Sans", Arial, sans-serif` : name);

function useKitTheme(): Partial<UITheme> {
  const color = usePalette();
  const corners = useCorners();
  const textScale = useTextScale();
  const name = useThemeName();
  const dark = isDark(name);
  return useMemo<Partial<UITheme>>(() => ({
    surface: color.surface, surfaceAlt: color.surfaceAlt, ink: color.ink, inkSoft: color.inkSoft, line: color.line,
    brand: color.brand, brandSoft: color.brandSoft, onBrand: color.onBrand, gold: color.gold, onGold: accentInk(name), goldSoft: color.goldSoft, goldInk: color.goldInk,
    success: color.success, successSoft: color.successSoft, warning: color.warning, warningSoft: color.warningSoft,
    danger: color.danger, dangerSoft: color.dangerSoft, info: color.info, infoSoft: color.infoSoft, scrim: color.scrim, fieldLine: color.fieldLine,
    heroFrom: color.heroFrom, heroTo: color.heroTo, onHero: color.onHero, heroEdge: dark ? color.heroTo : undefined,
    radius: { sm: corners.sm, md: corners.md, lg: corners.lg, xl: corners.xl }, font: { regular: family(font.regular), bold: family(font.bold) }, textScale,
  }), [color, corners, textScale, dark, name]);
}

export function KitBridge({ children, topInset }: { children: ReactNode; topInset?: number }) {
  useSalesMotion();
  const insets = useSafeAreaInsets();
  const top = topInset ?? insets.top;
  const theme = useKitTheme();
  const reduceMotion = useReducedMotionSetting();
  return <NatureCareUIProvider theme={theme} reduceMotion={reduceMotion}><ToastProvider topInset={top}>{children}</ToastProvider></NatureCareUIProvider>;
}

/** The kit's colours for a part of the screen drawn in another theme than the app's (the public sign-in pages' «nature»). */
export function KitTheme({ children }: { children: ReactNode }) {
  const theme = useKitTheme();
  const reduceMotion = useReducedMotionSetting();
  return <NatureCareUIProvider theme={theme} reduceMotion={reduceMotion}>{children}</NatureCareUIProvider>;
}
