// Maps the captain's active theme, card density and motion preference onto the shared NatureCare kit, and mounts
// the shared toasts once for the whole app.
import React, { useMemo, type ReactNode } from "react";
import { NatureCareUIProvider, ToastProvider, type UITheme } from "@naturecare/ui";
import { useMotion, useTheme, UiContext } from "./primitives";
import { leafOf } from "./palettes";
import { leafArt } from "./leafArt";
import icons from "./icon-paths.json";
import { family } from "./fonts";
import { REACH } from "./face";

/** The kit in the colours, letters and motion of the preferences around it: the whole app, or a part drawn with choices that are not kept yet. */
export function KitTheme({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const { prefs } = React.useContext(UiContext);
  const theme = useMemo<Partial<UITheme>>(() => ({
    // A surface stands by its ground alone: no outline, and a thread only inside it (the approved design).
    surface: colors.card, surfaceAlt: colors.soft, window: colors.bg, frame: colors.border, line: colors.hair, fieldLine: colors.field,
    ink: colors.text, inkSoft: colors.muted,
    brand: colors.primary, brandSoft: colors.soft, onBrand: "#FFFFFF", gold: colors.accent, goldSoft: colors.soft, goldInk: colors.text,
    success: colors.green, successSoft: colors.successFill, warning: colors.warning, warningSoft: colors.warningFill,
    danger: colors.red, dangerSoft: colors.dangerFill, info: colors.info, infoSoft: colors.infoFill,
    scrim: colors.scrim, font: { regular: family("Arabic"), semi: family("ArabicSemi"), bold: family("ArabicBold"), heavy: family("ArabicHeavy"), reach: REACH },
    radius: { sm: 15, md: 20, lg: 24, xl: 34 }, leaf: leafOf(colors), icons, leafArt,
    density: prefs.cardDensity === "comfortable" ? "comfortable" : "compact",
    textScale: prefs.font === "large" ? 1.15 : 1, hand: prefs.hand,
    // «ليل عميق» keeps a light green for text and its deeper action green for filled surfaces under white text.
    brandFill: colors.action, onGold: colors.onAccent,
    // The captain's hero card is a navy band with header ink.
    heroFrom: colors.navy, heroTo: colors.navy, onHero: colors.headerText,
  }), [colors, prefs.cardDensity, prefs.font, prefs.hand]);
  return <NatureCareUIProvider theme={theme} reduceMotion={!motion}>{children}</NatureCareUIProvider>;
}

export function KitBridge({ children, topInset = 0 }: { children: ReactNode; topInset?: number }) {
  return <KitTheme><ToastProvider topInset={topInset}>{children}</ToastProvider></KitTheme>;
}
