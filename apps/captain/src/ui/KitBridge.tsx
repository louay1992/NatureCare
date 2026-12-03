// Maps the captain's active theme, card density and motion preference onto the shared NatureCare kit, and mounts
// the shared toasts once for the whole app.
import React, { useMemo, type ReactNode } from "react";
import { NatureCareUIProvider, ToastProvider, type UITheme } from "@naturecare/ui";
import { Platform } from "react-native";
import { useMotion, useTheme, UiContext } from "./primitives";

const family = (name: string) => (Platform.OS === "web" ? `${name}, Roboto, "Segoe UI", "Noto Sans", Arial, sans-serif` : name);

export function KitBridge({ children, topInset = 0 }: { children: ReactNode; topInset?: number }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const { prefs } = React.useContext(UiContext);
  const theme = useMemo<Partial<UITheme>>(() => ({
    surface: colors.card, surfaceAlt: colors.soft, ink: colors.text, inkSoft: colors.muted, line: colors.border,
    brand: colors.primary, brandSoft: colors.soft, onBrand: "#FFFFFF", gold: colors.accent, goldSoft: colors.soft, goldInk: colors.text,
    success: colors.green, successSoft: colors.successFill, warning: colors.warning, warningSoft: colors.warningFill,
    danger: colors.red, dangerSoft: colors.dangerFill, info: colors.info, infoSoft: colors.infoFill,
    scrim: "rgba(8,30,18,0.70)", font: { regular: family("Arabic"), bold: family("ArabicBold") },
    density: prefs.cardDensity === "comfortable" ? "comfortable" : "compact",
    textScale: prefs.font === "large" ? 1.15 : 1,
    // «ليل عميق» keeps a light green for text and its deeper action green for filled surfaces under white text.
    brandFill: colors.action, onGold: colors.onAccent,
    // The captain's hero card is a navy band with header ink.
    heroFrom: colors.navy, heroTo: colors.navy, onHero: colors.headerText,
  }), [colors, prefs.cardDensity, prefs.font]);
  return <NatureCareUIProvider theme={theme} reduceMotion={!motion}><ToastProvider topInset={topInset}>{children}</ToastProvider></NatureCareUIProvider>;
}
