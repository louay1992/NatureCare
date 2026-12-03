// Maps the marketer's active theme and corner style onto the shared NatureCare kit, and mounts the shared toasts once
// for the whole app. The system "remove animations" setting is applied inside the kit.
import React, { useMemo, type ReactNode } from "react";
import { Platform } from "react-native";
import { NatureCareUIProvider, ToastProvider, type UITheme } from "@naturecare/ui";
import { isDark } from "./palettes";
import { useCorners, usePalette, useTextScale, useThemeName } from "./Theme";
import { font } from "./tokens";

const family = (name: string) => (Platform.OS === "web" ? `${name}, Roboto, "Segoe UI", "Noto Sans", Arial, sans-serif` : name);

export function KitBridge({ children, topInset = 0 }: { children: ReactNode; topInset?: number }) {
  const color = usePalette();
  const corners = useCorners();
  const textScale = useTextScale();
  const dark = isDark(useThemeName());
  const theme = useMemo<Partial<UITheme>>(() => ({
    surface: color.surface, surfaceAlt: color.surfaceAlt, ink: color.ink, inkSoft: color.inkSoft, line: color.line,
    brand: color.brand, brandSoft: color.brandSoft, onBrand: color.onBrand, gold: color.gold, goldSoft: color.goldSoft, goldInk: color.goldInk,
    success: color.success, successSoft: color.successSoft, warning: color.warning, warningSoft: color.warningSoft,
    danger: color.danger, dangerSoft: color.dangerSoft, info: color.info, infoSoft: color.infoSoft, scrim: color.scrim, fieldLine: color.fieldLine,
    heroFrom: color.heroFrom, heroTo: color.heroTo, onHero: color.onHero, heroEdge: dark ? color.heroTo : undefined,
    radius: { sm: corners.sm, md: corners.md, lg: corners.lg, xl: corners.xl }, font: { regular: family(font.regular), bold: family(font.bold) }, textScale,
  }), [color, corners, textScale, dark]);
  return <NatureCareUIProvider theme={theme}><ToastProvider topInset={topInset}>{children}</ToastProvider></NatureCareUIProvider>;
}
